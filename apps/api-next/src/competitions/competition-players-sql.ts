import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { StoredAccountType } from "@runeprofile/domain/account";
import { StartSource, Totals } from "@runeprofile/domain/competitions";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { support } from "../supporters/supporters-sql.ts";
import { Millis } from "./millis.ts";

const Id = Schema.Int;
const Names = Schema.Array(Schema.String);

const CompetitionPlayer = Schema.Struct({
  nameKey: Schema.String,
  username: Schema.String,
  isExcluded: Schema.Boolean,
  countsFrom: Millis,
  startTotals: Totals,
  startAt: Schema.NullOr(Millis),
  startSource: Schema.NullOr(StartSource),
  totals: Totals,
  confirmedAt: Schema.NullOr(Millis),
  /** They still have a check coming. */
  isWaiting: Schema.Boolean,
  /** Null for who has no profile. */
  profile: Schema.NullOr(
    Schema.Struct({
      username: Schema.String,
      accountType: StoredAccountType,
      perks: PerksOfSupport,
      clanName: Schema.NullOr(Schema.String),
      isBanned: Schema.Boolean,
    }),
  ),
});
export interface CompetitionPlayer extends Schema.Schema.Type<
  typeof CompetitionPlayer
> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** With who has to stay hidden. */
  const findAll = flow(
    SqlSchema.findAll({
      Request: Id,
      Result: CompetitionPlayer,
      execute: (id) => sql`
        select
          name_key,
          coalesce(accounts.username, players.username) as username,
          is_excluded,
          counts_from,
          start_totals,
          start_at,
          start_source,
          totals,
          confirmed_at,
          next_check_at is not null as is_waiting,
          case when accounts.id is not null then json_build_object(
            'username', accounts.username,
            'accountType', account_type,
            'perks', ${support(sql)},
            'clanName', clan_name,
            'isBanned', exists (
              select from bans where bans.account_id = accounts.id
            )
          ) end as profile
        from competition_players as players
        left join accounts on accounts.id = players.account_id
        where competition_id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** Nothing for a clan that never had a list. */
  const findRoster = flow(
    SqlSchema.findOneOption({
      Request: Id,
      Result: Schema.Struct({ names: Names }),
      execute: (competitionId) => sql`
        select array(
          select member->>'name' from jsonb_array_elements(members) as member
        ) as names
        from clan_rosters join competitions using (clan_id)
        where competitions.id = ${competitionId}
      `,
    }),
    Effect.orDie,
  );

  /**
   * The names among these that someone with a profile has or waits for, or that
   * we banned.
   */
  const findTakenNames = flow(
    SqlSchema.findAll({
      Request: Names,
      Result: Schema.Struct({ name: Schema.String }),
      execute: (names) => sql`
        select username as name from accounts
        where lower(username) = any(${names}::text[])
        union all
        select pending_username from accounts
        where lower(pending_username) = any(${names}::text[])
        union all
        select username from bans where lower(username) = any(${names}::text[])
      `,
    }),
    Effect.orDie,
  );

  return { findAll, findRoster, findTakenNames };
});
