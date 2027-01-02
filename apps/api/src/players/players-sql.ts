import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { BossProgress, KillReport } from "@runeprofile/domain/boss-progress";
import { SavedXp } from "@runeprofile/domain/player-state";

import { keepXpKnownAt } from "./xp-known-at-sql.ts";

export const Player = Schema.Struct({
  username: Schema.String,
  accountType: StoredAccountType,
  clanName: Schema.NullOr(Schema.String),
});
export type Player = typeof Player.Type;

/** What the hiscores said since the plugin last sent its numbers. */
const HiscoreState = Schema.Struct({
  /** The day of those numbers, when the hiscores had more. */
  raisedFrom: Schema.NullOr(Schema.String),
  /** Those that came with it. */
  activityIds: Schema.Array(Schema.String),
  /** What the plugin sent since that day. */
  killReports: Schema.NullOr(Schema.Array(KillReport)),
});
export interface HiscoreState extends Schema.Schema.Type<typeof HiscoreState> {}

const LockedRow = Schema.Struct({
  ...Player.fields,
  pendingUsername: Schema.NullOr(Schema.String),
  /** Their name in the game, since we keep track of it. */
  reportedName: Schema.NullOr(Schema.String),
  gimGroupSize: Schema.NullOr(Schema.Finite),
  forceResync: Schema.Boolean,
  forceResyncItems: Schema.Boolean,
  /** The day their XP and kill counts are from. */
  totalsDay: Schema.String,
  updatedAt: Timestamp.Timestamp,
});
export type LockedRow = typeof LockedRow.Type;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isBanned = (id: string) =>
    sql`exists (select from bans where account_id = ${id}) as is_banned`;

  const find = flow(
    SqlSchema.findOne({
      Request: AccountId,
      Result: Schema.Struct({
        isBanned: Schema.Boolean,
        player: Schema.NullOr(Player),
      }),
      execute: (id) => sql`
        select ${isBanned(id)}, (
          select json_build_object(
            'username', username, 'accountType', account_type, 'clanName', clan_name
          )
          from accounts where id = ${id}
        ) as player
      `,
    }),
    Effect.orDie,
  );

  const lockWith = (strength: "no key update" | "update") =>
    flow(
      SqlSchema.findOneOption({
        Request: AccountId,
        Result: LockedRow,
        execute: (id) => sql`
        select
          username,
          account_type,
          clan_name,
          pending_username,
          reported_name,
          gim_group_size,
          force_resync,
          force_resync_items,
          coalesce(totals_day, updated_at::date)::text as totals_day,
          updated_at
        from accounts where id = ${id}
        for ${sql.literal(strength)}
      `,
      }),
      Effect.orDie,
    );

  /** For a transaction. Others that change this player wait for the end of it. */
  const lock = lockWith("no key update");

  /** Who saves a session or anything else of theirs waits too. */
  const lockWithAllTheirs = lockWith("update");

  const lockId = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) =>
        sql`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`,
    }),
    Effect.orDie,
  );

  /** Not part of `lock`: a query that waits doesn't see what it waited for. */
  const findStanding = flow(
    SqlSchema.findOne({
      Request: AccountId,
      Result: Schema.Struct({
        isBanned: Schema.Boolean,
        bosses: Schema.NullOr(BossProgress),
        /** Null when the next numbers of the plugin change nothing about it. */
        hiscores: Schema.NullOr(HiscoreState),
      }),
      execute: (id) => sql`
        select ${isBanned(id)}, (
          select json_build_object(
            'killCounts', kill_counts,
            'personalBests', personal_bests,
            'highestKillCounts', highest_kill_counts
          )
          from boss_records where account_id = ${id}
        ) as bosses, (
          select json_build_object(
            'raisedFrom', raised_from,
            'activityIds', activity_ids,
            'killReports', kill_reports
          )
          from hiscore_checks
          where account_id = ${id}
            and (
              raised_from is not null
              or not isfinite(next_check_at)
              or misses < 0
              or xp_known_at is not null
            )
        ) as hiscores
      `,
    }),
    Effect.orDie,
  );

  const findXp = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ xp: SavedXp }),
      execute: (id) =>
        sql`select xp from player_skills where account_id = ${id}`,
    }),
    Effect.orDie,
  );

  const setDefaultClogPage = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, page: Schema.String }),
      execute: ({ id, page }) => sql`
        ${keepXpKnownAt(sql, sql`id = ${id}`)}
        update accounts set default_clog_page = ${page}, updated_at = now()
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** What doesn't go away with the account by itself. */
  const removeProgress = (id: AccountId) =>
    sql
      .batch([
        sql`delete from activities where account_id = ${id}`,
        sql`delete from boss_records where account_id = ${id}`,
        sql`delete from combat_achievement_tiers where account_id = ${id}`,
        sql`delete from combat_achievement_varps where account_id = ${id}`,
      ])
      .pipe(Effect.orDie);

  const remove = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) =>
        sql.batch([
          // The page stays with the clan, without who paid for it.
          sql`
            update clan_sponsors set patreon_user_id = null
            where sponsor_id = ${id} and patreon_user_id is not null
          `,
          sql`
            delete from clan_claims
            where account_id = ${id} and status = 'pending'
          `,
          sql`
            update clans set owner_id = null, owner_left_at = now()
            where owner_id = ${id}
          `,
          sql`delete from accounts where id = ${id}`,
        ]),
    }),
    Effect.orDie,
  );

  return {
    find,
    lock,
    lockWithAllTheirs,
    lockId,
    findStanding,
    findXp,
    setDefaultClogPage,
    removeProgress,
    remove,
  };
});
