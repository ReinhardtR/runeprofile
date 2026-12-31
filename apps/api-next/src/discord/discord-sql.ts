import { Array, Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { isNotBanned } from "../bans/bans-sql.ts";
import { support } from "../supporters/supporters-sql.ts";

const Channel = Schema.String;
const Username = Schema.String;

const Watch = Schema.Struct({
  channel: Channel,
  type: Schema.Literals(["player", "clan"]),
  /** An account id, or the name of a clan in lower case. */
  target: Schema.String,
});

/** Still has to go through `parseDiscordChannelSettings`. */
const StoredSettings = Schema.Unknown;

const Watched = Schema.Struct({
  accountId: AccountId,
  clan: Schema.NullOr(Schema.String),
});

/** A channel that hears of a player. */
const Watcher = Schema.Struct({
  channel: Channel,
  settings: Schema.NullOr(StoredSettings),
});
export interface Watcher extends Schema.Schema.Type<typeof Watcher> {}

const Name = Schema.Struct({ name: Schema.String });
const namesOf = Effect.map(Array.map(({ name }: typeof Name.Type) => name));

const MAX_SUGGESTIONS = 10;

/** In a name, "%" and "_" are nothing special. */
const startsWith = (typed: string) =>
  `${typed.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findAccountId = flow(
    SqlSchema.findOneOption({
      Request: Username,
      Result: Schema.Struct({ id: AccountId }),
      execute: (username) => sql`
        select id from accounts
        where lower(username) = ${username.toLowerCase()}
        limit 1
      `,
    }),
    Effect.orDie,
  );

  const suggestPlayers = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Name,
      execute: (typed) => sql`
        select username as name from accounts
        where lower(username) like ${startsWith(typed)} and ${isNotBanned(sql)}
        order by lower(username)
        limit ${MAX_SUGGESTIONS}
      `,
    }),
    Effect.orDie,
    namesOf,
  );

  const suggestClans = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Name,
      execute: (typed) => sql`
        select distinct clan_name as name from accounts
        where lower(clan_name) like ${startsWith(typed)}
        order by clan_name
        limit ${MAX_SUGGESTIONS}
      `,
    }),
    Effect.orDie,
    namesOf,
  );

  /** Gives nothing when the channel has it already. */
  const addWatch = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: Schema.String, ...Watch.fields }),
      Result: Schema.Struct({ id: Schema.String }),
      execute: ({ id, channel, type, target }) => sql`
        insert into discord_watches (id, channel_id, target_type, target_id)
        values (${id}, ${channel}, ${type}, ${target})
        on conflict do nothing
        returning id
      `,
    }),
    Effect.orDie,
  );

  const removeWatch = flow(
    SqlSchema.void({
      Request: Watch,
      execute: ({ channel, type, target }) => sql`
        delete from discord_watches
        where channel_id = ${channel}
          and target_type = ${type}
          and lower(target_id) = lower(${target})
      `,
    }),
    Effect.orDie,
  );

  const findWatchedPlayers = flow(
    SqlSchema.findAll({
      Request: Channel,
      Result: Name,
      // Fails when one of them deleted their profile.
      execute: (channel) => sql`
        select username as name
        from discord_watches
        left join accounts on accounts.id = target_id
        where channel_id = ${channel} and target_type = 'player'
      `,
    }),
    Effect.orDie,
    namesOf,
  );

  const findWatchedClans = flow(
    SqlSchema.findAll({
      Request: Channel,
      Result: Name,
      execute: (channel) => sql`
        select target_id as name from discord_watches
        where channel_id = ${channel} and target_type = 'clan'
      `,
    }),
    Effect.orDie,
    namesOf,
  );

  const findSettings = flow(
    SqlSchema.findOneOption({
      Request: Channel,
      Result: Schema.Struct({ settings: StoredSettings }),
      execute: (channel) => sql`
        select settings from discord_channel_settings
        where channel_id = ${channel}
      `,
    }),
    Effect.orDie,
  );

  /**
   * For a transaction: others wait until the end of it. Not a lock on the row,
   * as a channel without settings has none.
   */
  const lockSettings = flow(
    SqlSchema.void({
      Request: Channel,
      execute: (channel) => sql`
        select pg_advisory_xact_lock(
          hashtextextended('discord_channel_settings ' || ${channel}, 0)
        )
      `,
    }),
    Effect.orDie,
  );

  const saveSettings = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        channel: Channel,
        settings: Schema.fromJsonString(StoredSettings),
      }),
      execute: ({ channel, settings }) => sql`
        insert into discord_channel_settings (channel_id, settings)
        values (${channel}, ${settings}::jsonb)
        on conflict (channel_id)
        do update set settings = excluded.settings, updated_at = now()
      `,
    }),
    Effect.orDie,
  );

  const removeSettings = flow(
    SqlSchema.void({
      Request: Channel,
      execute: (channel) => sql`
        delete from discord_channel_settings where channel_id = ${channel}
      `,
    }),
    Effect.orDie,
  );

  /** A watch on a player, or on the clan they are in. */
  const watches = ({ accountId, clan }: typeof Watched.Encoded) => sql`
    ((target_type = 'player' and target_id = ${accountId})
      or (target_type = 'clan' and lower(target_id) = ${clan?.toLowerCase()}))
  `;

  const findWatchers = flow(
    SqlSchema.findAll({
      Request: Watched,
      Result: Watcher,
      execute: (watched) => sql`
        select channel_id as channel, settings
        from (
          select distinct channel_id from discord_watches
          where ${watches(watched)}
        ) watchers
        left join discord_channel_settings using (channel_id)
      `,
    }),
    Effect.orDie,
  );

  /** The same channels, with why each of them hears of the player. */
  const findWatches = flow(
    SqlSchema.findAll({
      Request: Watched,
      Result: Schema.Struct({
        channelId: Channel,
        via: Schema.Array(Watch.fields.type),
      }),
      execute: (watched) => sql`
        select channel_id, array_agg(distinct target_type) as via
        from discord_watches
        where ${watches(watched)}
        group by channel_id
        order by min(created_at), channel_id
      `,
    }),
    Effect.orDie,
  );

  const findPerks = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ perks: PerksOfSupport }),
      execute: (accountId) => sql`
        select ${support(sql)} as perks from accounts where id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  return {
    findAccountId,
    suggestPlayers,
    suggestClans,
    addWatch,
    removeWatch,
    findWatchedPlayers,
    findWatchedClans,
    findSettings,
    lockSettings,
    saveSettings,
    removeSettings,
    findWatchers,
    findWatches,
    findPerks,
  };
});
