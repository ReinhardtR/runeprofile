import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { BossProgress } from "@runeprofile/domain/boss-progress";
import { RosterMember } from "@runeprofile/domain/clan-roster";
import { BEHIND_FOR, Stage } from "@runeprofile/domain/competitions";
import { SavedXp } from "@runeprofile/domain/player-state";

import { isNotBanned } from "../bans/bans-sql.ts";
import { Millis } from "./millis.ts";

const Id = Schema.Int;

const OpenCompetition = Schema.Struct({
  id: Id,
  clanName: Schema.String,
  metrics: Schema.Array(Schema.Finite),
  startsAt: Millis,
  endsAt: Millis,
  stage: Stage,
  /** From when the list is that its players are from. */
  rosterAt: Schema.NullOr(Millis),
  /** The last list of the clan. Null when it never had one. */
  roster: Schema.NullOr(
    Schema.Struct({ members: Schema.Array(RosterMember), takenAt: Millis }),
  ),
});
export interface OpenCompetition extends Schema.Schema.Type<
  typeof OpenCompetition
> {}

const Member = Schema.Struct({
  id: AccountId,
  username: Schema.String,
  pendingUsername: Schema.NullOr(Schema.String),
  xp: Schema.NullOr(SavedXp),
  bosses: Schema.NullOr(BossProgress),
  /** When we last heard their numbers, and whether that was by a sync. */
  knownAt: Millis,
  isSync: Schema.Boolean,
});
export interface Member extends Schema.Schema.Type<typeof Member> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const isOpen = sql`settled_at is null and cancelled_at is null`;

  /** The ones that may have something to do. */
  const findDue = flow(
    SqlSchema.findAll({
      Request: Millis,
      Result: Schema.Struct({ id: Id }),
      execute: (now) => sql`
        select competitions.id from competitions
        left join clan_rosters using (clan_id)
        where ${isOpen} and starts_at <= ${now} and (
          stage in ('planned', 'ended')
          or ends_at <= ${now}::timestamp + interval '12 hours'
          or date_trunc('milliseconds', taken_at) is distinct from roster_at
        )
        order by starts_at, competitions.id
      `,
    }),
    Effect.orDie,
  );

  /** For a transaction. None when it's over, or another run has it. */
  const lock = flow(
    SqlSchema.findOneOption({
      Request: Id,
      Result: OpenCompetition,
      execute: (id) => sql`
        select
          competitions.id,
          clans.name as clan_name,
          metrics,
          starts_at,
          ends_at,
          stage,
          roster_at,
          case when taken_at is not null then json_build_object(
            'members', members,
            'takenAt', to_char(taken_at, 'YYYY-MM-DD HH24:MI:SS.US')
          ) end as roster
        from competitions
        join clans on clans.id = clan_id
        left join clan_rosters using (clan_id)
        where competitions.id = ${id} and ${isOpen}
        for update of competitions skip locked
      `,
    }),
    Effect.orDie,
  );

  const saveStage = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        id: Id,
        stage: Stage,
        rosterAt: Schema.NullOr(Millis),
      }),
      execute: ({ id, ...change }) =>
        sql`update competitions set ${sql.update(change)} where id = ${id}`,
    }),
    Effect.orDie,
  );

  /** Everyone whose profile says that they are in the clan. */
  const findMembers = flow(
    SqlSchema.findAll({
      Request: Schema.String,
      Result: Member,
      execute: (clan) => sql`
        select
          id,
          username,
          pending_username,
          xp,
          (
            select json_build_object(
              'killCounts', kill_counts,
              'personalBests', personal_bests,
              'highestKillCounts', highest_kill_counts
            )
            from boss_records where account_id = accounts.id
          ) as bosses,
          coalesce(xp_known_at, updated_at) as known_at,
          xp_known_at is null as is_sync
        from accounts
        left join player_skills on player_skills.account_id = accounts.id
        left join hiscore_checks on hiscore_checks.account_id = accounts.id
        where lower(clan_name) = ${clan.toLowerCase()} and ${isNotBanned(sql)}
        order by updated_at desc
      `,
    }),
    Effect.orDie,
  );

  const findKeys = flow(
    SqlSchema.findAll({
      Request: Id,
      Result: Schema.Struct({
        nameKey: Schema.String,
        accountId: Schema.NullOr(AccountId),
      }),
      execute: (id) => sql`
        select name_key, account_id from competition_players
        where competition_id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const hasGained = sql`exists (
    select from unnest(start_totals, totals) as metric(before, now)
    where now > before
  )`;

  /** Who the hiscores are asked about when a stage begins, and when. */
  const planChecks = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        id: Id,
        stage: Schema.Literals(["half_day_left", "two_hours_left", "ended"]),
        now: Millis,
        endsAt: Millis,
      }),
      execute: ({ id, stage, now, endsAt }) => {
        // From a sync right after the end, so only who gained is checked, once
        // the hiscores can't be behind on them.
        const isLast = sql`(
          totals_source is not distinct from 'plugin' and totals_at >= ${endsAt}
        )`;
        const { who, at } = {
          half_day_left: {
            who: sql`(
              totals_at is null
              or totals_at < ${now}::timestamp - interval '24 hours'
            )`,
            at: sql`${now}::timestamp`,
          },
          two_hours_left: { who: hasGained, at: sql`${now}::timestamp` },
          ended: {
            who: sql`(not ${isLast} or ${hasGained})`,
            at: sql`case
              when ${isLast}
                then totals_at + make_interval(secs => ${BEHIND_FOR / 1_000})
              else ${now}::timestamp
            end`,
          },
        }[stage];
        return sql`
          update competition_players set next_check_at = ${at}, misses = 0
          where competition_id = ${id} and ${who}
        `;
      },
    }),
    Effect.orDie,
  );

  const settle = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: Id, now: Millis }),
      execute: ({ id, now }) => sql`
        with forgotten as (
          update competition_players set next_check_at = null
          where competition_id = ${id} and next_check_at is not null
        )
        update competitions set settled_at = ${now} where id = ${id}
      `,
    }),
    Effect.orDie,
  );

  /** In the next day, of a player and of the clan that they say they are in. */
  const findTimes = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId, now: Millis }),
      Result: Schema.Struct({ startsAt: Millis, endsAt: Millis }),
      execute: ({ accountId, now }) => sql`
        select starts_at, ends_at
        from competition_players
        join competitions on competitions.id = competition_id
        where account_id = ${accountId}
          and ${isOpen}
          and ends_at > ${now}
          and ends_at <= ${now}::timestamp + interval '1 day'
        union
        select starts_at, ends_at
        from accounts
        join clans on lower(name) = lower(clan_name)
        join competitions on clan_id = clans.id
        where accounts.id = ${accountId}
          and blocked_at is null
          and ${isOpen}
          and stage = 'planned'
          and ends_at > ${now}
          and starts_at <= ${now}::timestamp + interval '1 day'
      `,
    }),
    Effect.orDie,
  );

  return {
    findDue,
    lock,
    saveStage,
    findMembers,
    findKeys,
    planChecks,
    settle,
    findTimes,
  };
});
