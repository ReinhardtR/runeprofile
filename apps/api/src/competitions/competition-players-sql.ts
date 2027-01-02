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
  competitionId: Id,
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
      pendingUsername: Schema.NullOr(Schema.String),
      /** So the last list can have their old name. */
      isRenamedSinceList: Schema.Boolean,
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

  /** With who has to stay hidden. The competitions are of one clan. */
  const findAll = flow(
    SqlSchema.findAll({
      Request: Schema.Array(Id),
      Result: CompetitionPlayer,
      execute: (ids) => sql`
        select
          competition_id,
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
            'pendingUsername', pending_username,
            'isRenamedSinceList', exists (
              select from name_changes
              where name_changes.account_id = accounts.id
                and changed_at > (
                  select taken_at from clan_rosters
                  join competitions using (clan_id)
                  where competitions.id = players.competition_id
                )
            ),
            'accountType', account_type,
            'perks', ${support(sql)},
            'clanName', clan_name,
            'isBanned', exists (
              select from bans where bans.account_id = accounts.id
            )
          ) end as profile
        from competition_players as players
        left join accounts on accounts.id = players.account_id
        where competition_id = any(${ids}::int[])
      `,
    }),
    Effect.orDie,
  );

  /** Also one that was undone. Nothing for a clan that never had a list. */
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

  return { findAll, findRoster };
});
