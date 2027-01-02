import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import { AccountId } from "@runeprofile/domain/account";
import { STALE_HOLDER_DAYS } from "@runeprofile/runescape/usernames";

import { keepXpKnownAt } from "../players/xp-known-at-sql.ts";

const NameClaim = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  /** The name they have in the game, that someone else has with us. */
  pendingUsername: Schema.String,
});
export interface NameClaim extends Schema.Schema.Type<typeof NameClaim> {}

const Holder = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  pendingUsername: Schema.NullOr(Schema.String),
  accountType: Schema.Finite,
  updatedAt: Timestamp.Timestamp,
});
export interface Holder extends Schema.Schema.Type<typeof Holder> {}

const Seen = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  updatedAt: Timestamp.Timestamp,
});
export interface Seen extends Schema.Schema.Type<typeof Seen> {}

/** Someone who got another name. */
const Move = Schema.Struct({
  id: AccountId,
  from: Schema.String,
  to: Schema.String,
});
export interface Move extends Schema.Schema.Type<typeof Move> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findHolder = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ name: Schema.String, except: AccountId }),
      Result: Holder,
      execute: ({ name, except }) => sql`
        select id, username, pending_username, account_type, updated_at
        from accounts
        where lower(username) = ${name.toLowerCase()} and id <> ${except}
      `,
    }),
    Effect.orDie,
  );

  /** Those that synced or moved since we looked are left out. */
  const lockUnchanged = flow(
    SqlSchema.findAll({
      Request: Schema.Array(Seen),
      Result: Schema.Struct({ id: AccountId }),
      execute: (holders) => sql`
        select id from accounts
        join unnest(
          ${holders.map(({ id }) => id)}::text[],
          ${holders.map(({ username }) => username)}::text[],
          ${holders.map(({ updatedAt }) => updatedAt)}::timestamp[]
        ) as seen(id, username, updated_at) using (id, username, updated_at)
        order by id
        for no key update of accounts
      `,
    }),
    Effect.orDie,
  );

  /** For the player it's about, before they get the name they asked for. */
  const rename = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, username: Schema.String }),
      execute: ({ id, username }) => sql`
        update accounts set username = ${username} where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /**
   * As if their plugin said so, but this is no sync, so `updated_at` stays. They
   * weren't on the hiscores with the old name, so they get another turn.
   */
  const renameForGood = flow(
    SqlSchema.void({
      Request: Move,
      execute: ({ id, from, to }) => sql`
        with changed as (
          insert into name_changes (account_id, old_name, new_name)
          values (${id}, ${from}, ${to})
        ), check_again as (
          update hiscore_checks set next_check_at = now(), misses = 0
          where account_id = ${id} and misses <> 0
        ), compete_again as (
          update competition_players set next_check_at = now(), misses = 0
          from competitions
          where competitions.id = competition_id
            and account_id = ${id}
            and misses <> 0
            and settled_at is null
        )
        update accounts set username = ${to}, reported_name = ${to}
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** For someone who hasn't synced for long. */
  const archive = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, username: Schema.String }),
      execute: ({ id, username }) => sql`
        ${keepXpKnownAt(sql, sql`id = ${id}`)}
        update accounts set
          username = ${username},
          clan_name = null,
          clan_rank = null,
          clan_icon = null,
          clan_title = null,
          group_name = null,
          updated_at = now()
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const givePending = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`
        ${keepXpKnownAt(sql, sql`id = ${id}`)}
        update accounts set
          username = pending_username,
          pending_username = null,
          updated_at = now()
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const lockClaim = flow(
    SqlSchema.findOneOption({
      Request: NameClaim,
      Result: Schema.Struct({ id: AccountId }),
      execute: ({ id, username, pendingUsername }) => sql`
        select id from accounts
        where id = ${id}
          and username = ${username}
          and pending_username = ${pendingUsername}
        for no key update
      `,
    }),
    Effect.orDie,
  );

  /** Who gets a name now that it's free. Nobody when someone has it. */
  const lockWaiting = flow(
    SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Move,
      execute: (name) => sql`
        select id, username as "from", pending_username as "to"
        from accounts
        where lower(pending_username) = ${name.toLowerCase()} and not exists (
          select from accounts as holder
          where lower(holder.username) = ${name.toLowerCase()}
            and holder.id <> accounts.id
        )
        -- Who still plays goes first.
        order by updated_at desc
        limit 1
        for no key update
      `,
    }),
    Effect.orDie,
  );

  /**
   * Claims on the name of someone who is gone, or hasn't synced for long. Not
   * when they synced after the claim: then the name is theirs.
   */
  const findStaleClaims = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ limit: Schema.Int }),
      Result: NameClaim,
      execute: ({ limit }) => sql`
        select claimant.id, claimant.username, claimant.pending_username
        from accounts as claimant
        left join accounts as holder
          on lower(holder.username) = lower(claimant.pending_username)
          and holder.id <> claimant.id
        where claimant.pending_username is not null and (
          holder.id is null or (
            holder.updated_at < now() - make_interval(days => ${STALE_HOLDER_DAYS})
            and claimant.updated_at > holder.updated_at
          )
        )
        order by holder.updated_at, claimant.updated_at desc
        limit ${limit}
      `,
    }),
    Effect.orDie,
  );

  return {
    findHolder,
    lockUnchanged,
    rename,
    renameForGood,
    archive,
    givePending,
    lockClaim,
    lockWaiting,
    findStaleClaims,
  };
});
