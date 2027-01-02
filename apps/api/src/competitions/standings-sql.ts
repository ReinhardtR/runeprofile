import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { BossProgress } from "@runeprofile/domain/boss-progress";
import {
  Stage,
  StartSource,
  Totals,
  TotalsSource,
} from "@runeprofile/domain/competitions";
import { SavedXp } from "@runeprofile/domain/player-state";

import { Millis } from "./millis.ts";

const Time = Schema.NullOr(Millis);

const standing = {
  countsFrom: Millis,
  startTotals: Totals,
  startAt: Time,
  startSource: Schema.NullOr(StartSource),
  totals: Totals,
  totalsAt: Time,
  totalsSource: Schema.NullOr(TotalsSource),
  confirmedAt: Time,
};

const NewStanding = Schema.Struct({
  ...standing,
  competitionId: Schema.Int,
  nameKey: Schema.String,
  username: Schema.String,
  accountId: Schema.NullOr(AccountId),
  nextCheckAt: Time,
});

const OpenStanding = Schema.Struct({
  ...NewStanding.fields,
  /** Their profile wasn't there yet when they joined. */
  isLinkedByName: Schema.Boolean,
  isExcluded: Schema.Boolean,
  misses: Schema.Finite,
  metrics: Schema.Array(Schema.Finite),
  endsAt: Millis,
  stage: Stage,
  /** The name on their profile, which can be another one since. */
  profileName: Schema.NullOr(Schema.String),
});
export interface OpenStanding extends Schema.Schema.Type<typeof OpenStanding> {}

/** Someone by their account, or by their name when they have no profile. */
const Player = Schema.Struct({
  accountId: Schema.NullOr(AccountId),
  nameKey: Schema.NullOr(Schema.String),
});
export interface Player extends Schema.Schema.Type<typeof Player> {}

const ClaimedPlayer = Schema.Struct({
  ...Player.fields,
  username: Schema.String,
  accountType: Schema.NullOr(StoredAccountType),
  /** Someone else says the name is theirs, or they have another one now. */
  isNameContested: Schema.Boolean,
});
export interface ClaimedPlayer extends Schema.Schema.Type<
  typeof ClaimedPlayer
> {}

const Key = Schema.Struct({
  competitionId: Schema.Int,
  nameKey: Schema.String,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isOpen = sql`stage <> 'planned' and settled_at is null`;

  /**
   * For every sync, and nearly all of those are of players without a
   * competition. So this has to stay as cheap as it is.
   */
  const isInOne = flow(
    SqlSchema.findOne({
      Request: Schema.Struct({
        accountId: AccountId,
        nameKey: Schema.String,
      }),
      Result: Schema.Struct({ isInOne: Schema.Boolean }),
      execute: ({ accountId, nameKey }) => sql`
        select exists (
          select from competition_players
          join competitions on competitions.id = competition_id
          where account_id = ${accountId} and ${isOpen}
        ) or exists (
          select from competition_players
          join competitions on competitions.id = competition_id
          where account_id is null and name_key = ${nameKey} and ${isOpen}
        ) as is_in_one
      `,
    }),
    Effect.orDie,
  );

  /** In the open competitions. Others that change these wait for the end. */
  const lockOpen = flow(
    SqlSchema.findAll({
      Request: Player,
      Result: OpenStanding,
      execute: ({ accountId, nameKey }) => sql`
        select
          players.*,
          metrics,
          ends_at,
          stage,
          accounts.username as profile_name
        from competition_players as players
        join competitions on competitions.id = competition_id
        left join accounts on accounts.id = account_id
        where ${isOpen} and (
          account_id = ${accountId}
          or (account_id is null and name_key = ${nameKey})
        )
        order by competition_id, name_key
        for update of players
      `,
    }),
    Effect.orDie,
  );

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        ...Key.fields,
        ...standing,
        accountId: Schema.NullOr(AccountId),
        isLinkedByName: Schema.Boolean,
        isExcluded: Schema.Boolean,
        nextCheckAt: Time,
        misses: Schema.Int,
      }),
      execute: ({ competitionId, nameKey, ...row }) => sql`
        update competition_players set
          account_id = ${row.accountId},
          is_linked_by_name = ${row.isLinkedByName},
          is_excluded = ${row.isExcluded},
          start_totals = ${row.startTotals}::int[],
          start_at = ${row.startAt},
          start_source = ${row.startSource},
          totals = ${row.totals}::int[],
          totals_at = ${row.totalsAt},
          totals_source = ${row.totalsSource},
          confirmed_at = ${row.confirmedAt},
          next_check_at = ${row.nextCheckAt},
          misses = ${row.misses}
        where competition_id = ${competitionId} and name_key = ${nameKey}
      `,
    }),
    Effect.orDie,
  );

  /** Unless someone else in it has that name. */
  const rename = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        ...Key.fields,
        newKey: Schema.String,
        username: Schema.String,
      }),
      execute: ({ competitionId, nameKey, newKey, username }) => sql`
        update competition_players
        set name_key = ${newKey}, username = ${username}
        where competition_id = ${competitionId}
          and name_key = ${nameKey}
          and not exists (
            select from competition_players
            where competition_id = ${competitionId} and name_key = ${newKey}
          )
      `,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.void({
      Request: Key,
      execute: ({ competitionId, nameKey }) => sql`
        delete from competition_players
        where competition_id = ${competitionId} and name_key = ${nameKey}
      `,
    }),
    Effect.orDie,
  );

  /** Nothing for who is in it already. */
  const add = flow(
    SqlSchema.void({
      Request: Schema.fromJsonString(
        Schema.Array(
          NewStanding.pipe(
            Schema.encodeKeys({
              competitionId: "competition_id",
              nameKey: "name_key",
              accountId: "account_id",
              countsFrom: "counts_from",
              startTotals: "start_totals",
              startAt: "start_at",
              startSource: "start_source",
              totalsAt: "totals_at",
              totalsSource: "totals_source",
              confirmedAt: "confirmed_at",
              nextCheckAt: "next_check_at",
            }),
          ),
        ),
      ),
      execute: (rows) => sql`
        insert into competition_players (
          competition_id, name_key, username, account_id, counts_from,
          start_totals, start_at, start_source,
          totals, totals_at, totals_source, confirmed_at, next_check_at
        )
        select
          competition_id, name_key, username, account_id, counts_from,
          start_totals, start_at, start_source,
          totals, totals_at, totals_source, confirmed_at, next_check_at
        from json_populate_recordset(null::competition_players, ${rows}::json)
        on conflict do nothing
      `,
    }),
    Effect.orDie,
  );

  /**
   * Whose turn it is, in every competition where it's theirs, so one answer is
   * enough. Nobody else gets them, until it took so long that this must have
   * stopped halfway.
   */
  const claim = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ now: Millis, until: Millis }),
      Result: ClaimedPlayer,
      execute: ({ now, until }) => sql`
        with due as (
          select account_id, name_key, username
          from competition_players
          join competitions on competitions.id = competition_id
          where next_check_at <= ${now} and ${isOpen}
          order by next_check_at, competition_id, name_key
          limit 1
          for update of competition_players skip locked
        ), claimed as (
          update competition_players as players set next_check_at = ${until}
          from due
          where next_check_at <= ${now} and (
            players.account_id = due.account_id
            or (
              players.account_id is null and due.account_id is null
              and players.name_key = due.name_key
            )
          )
        )
        select
          account_id,
          -- Someone else can have the name that they came in with.
          case when account_id is null then name_key end as name_key,
          coalesce(accounts.username, due.username) as username,
          account_type,
          account_id is not null and (
            pending_username is not null or exists (
              select from accounts as others
              where lower(others.pending_username) = lower(accounts.username)
            )
          ) as is_name_contested
        from due left join accounts on accounts.id = account_id
      `,
    }),
    Effect.orDie,
  );

  /** What their profile has, and when that is from. */
  const findProfile = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({
        xp: Schema.NullOr(SavedXp),
        bosses: Schema.NullOr(BossProgress),
        /** Null when the last numbers aren't from a sync. */
        syncedAt: Time,
      }),
      execute: (id) => sql`
        select
          xp,
          (
            select json_build_object(
              'killCounts', kill_counts,
              'personalBests', personal_bests,
              'highestKillCounts', highest_kill_counts
            )
            from boss_records where account_id = accounts.id
          ) as bosses,
          case when xp_known_at is null then updated_at end as synced_at
        from accounts
        left join player_skills on player_skills.account_id = accounts.id
        left join hiscore_checks on hiscore_checks.account_id = accounts.id
        where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  return {
    isInOne,
    lockOpen,
    save,
    rename,
    remove,
    add,
    claim,
    findProfile,
  };
});
