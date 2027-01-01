import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { CLAN_OWNER_RANK, ClanRole } from "@runeprofile/domain/clan";

import { isNotBanned } from "../bans/bans-sql.ts";

const Standing = Schema.Struct({
  username: Schema.String,
  clanName: Schema.NullOr(Schema.String),
  /** Null until someone claims the clan. */
  clanId: Schema.NullOr(Schema.Int),
  isBlocked: Schema.Boolean,
  /** Their own game says so, which anyone can make up. */
  isGameOwner: Schema.Boolean,
  role: Schema.NullOr(ClanRole),
});
export interface Standing extends Schema.Schema.Type<typeof Standing> {}

/** Whether `clans` has this name. Not once another one got it from them. */
export const isCalled = (
  sql: SqlClient.SqlClient,
  name: Statement.Fragment,
) => sql`(
  clans.name_lost_at is null and lower(clans.name) = lower(${name})
)`;

/** A player's `Standing` in the clan they are in. None for who is banned. */
export const standingOf = (sql: SqlClient.SqlClient, id: string) => sql`
  select
    username,
    nullif(clan_name, '') as clan_name,
    clans.id as clan_id,
    blocked_at is not null as is_blocked,
    is_game_owner,
    case
      when blocked_at is not null then null
      when is_game_owner and owner_id = accounts.id then 'owner'
      when clan_staff.account_id is not null then 'staff'
    end as role
  from accounts
  cross join lateral (
    select coalesce(clan_name <> '' and clan_rank = ${CLAN_OWNER_RANK}, false)
      as is_game_owner
  ) as game
  left join clans on ${isCalled(sql, sql`clan_name`)}
  left join clan_staff
    on clan_staff.account_id = accounts.id and clan_staff.clan_id = clans.id
  where accounts.id = ${id} and ${isNotBanned(sql)}
`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findStanding = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Standing,
      execute: (id) => standingOf(sql, id),
    }),
    Effect.orDie,
  );

  /** For a transaction. Others that change this clan wait for the end of it. */
  const lockClan = flow(
    SqlSchema.void({
      Request: Schema.Int,
      execute: (id) =>
        sql`select from clans where id = ${id} for no key update`,
    }),
    Effect.orDie,
  );

  return { findStanding, lockClan };
});
