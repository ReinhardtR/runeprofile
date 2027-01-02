import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { BossProgress } from "@runeprofile/domain/boss-progress";
import { RosterMember } from "@runeprofile/domain/clan-roster";
import {
  BEHIND_FOR,
  Stage,
  isAboutBosses,
} from "@runeprofile/domain/competitions";
import { SavedXp } from "@runeprofile/domain/player-state";

import { isNotBanned } from "../bans/bans-sql.ts";
import { isCalled } from "../clans/clan-access-sql.ts";
import { Millis } from "./millis.ts";

const Id = Schema.Int;

const OpenCompetition = Schema.Struct({
  id: Id,
  clanId: Id,
  clanName: Schema.String,
  /** False once another clan got it. */
  hasName: Schema.Boolean,
  metrics: Schema.Array(Schema.Finite),
  startsAt: Millis,
  endsAt: Millis,
  stage: Stage,
  /** From when the list is that its players are from. */
  rosterAt: Schema.NullOr(Millis),
  /** The last list of the clan. Null when it has none, or that was undone. */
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
  /** By their profile. Another clan can have the old one by now. */
  hasNewName: Schema.Boolean,
  xp: Schema.NullOr(SavedXp),
  bosses: Schema.NullOr(BossProgress),
  /** When we last heard their numbers, and whether that was by a sync. */
  knownAt: Millis,
  isSync: Schema.Boolean,
});
export interface Member extends Schema.Schema.Type<typeof Member> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** The ones that may have something to do. */
  const findDue = flow(
    SqlSchema.findAll({
      Request: Millis,
      Result: Schema.Struct({ id: Id, isLongOver: Schema.Boolean }),
      execute: (now) => sql`
        select
          competitions.id,
          stage = 'ended'
            and ends_at < ${now}::timestamp - interval '1 hour' as is_long_over
        from competitions
        left join clan_rosters
          on clan_rosters.clan_id = competitions.clan_id and undone_at is null
        where settled_at is null and starts_at <= ${now} and (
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
          competitions.clan_id,
          clans.name as clan_name,
          name_lost_at is null as has_name,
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
        join clans on clans.id = competitions.clan_id
        left join clan_rosters
          on clan_rosters.clan_id = competitions.clan_id and undone_at is null
        where competitions.id = ${id} and settled_at is null
        for update of competitions skip locked
      `,
    }),
    Effect.orDie,
  );

  const moveTimes = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: Id, startsAt: Millis, endsAt: Millis }),
      execute: ({ id, ...times }) =>
        sql`update competitions set ${sql.update(times)} where id = ${id}`,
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

  /**
   * Everyone whose profile says that they are in the clan, or in what it was
   * called before: that's all we know until they sync. Not when another clan has
   * that name now.
   */
  const findMembers = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ clanName: Schema.String, clanId: Id }),
      Result: Member,
      execute: ({ clanName, clanId }) => sql`
        select
          id,
          username,
          pending_username,
          lower(clan_name) = ${clanName.toLowerCase()} as has_new_name,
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
        where lower(clan_name) = any(array(
          select ${clanName.toLowerCase()}
          union all
          select lower(old_name) from clan_name_changes
          where clan_id = ${clanId} and not exists (
            select from clans
            where clans.id <> ${clanId} and ${isCalled(sql, sql`old_name`)}
          )
        )) and ${isNotBanned(sql)}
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
        metrics: Schema.Array(Schema.Finite),
      }),
      execute: ({ id, stage, now, endsAt, metrics }) => {
        // From a sync right after the end, so only who gained is checked, once
        // the hiscores can't be behind on them. But a plugin doesn't know of
        // kills on a phone.
        const isLast = sql`(
          ${!isAboutBosses(metrics)}
          and totals_source is not distinct from 'plugin'
          and totals_at >= ${endsAt}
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

  /** Whose turn with the hiscores it was before this, and nobody asked. */
  const findOverdue = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ id: Id, before: Millis }),
      Result: Schema.Struct({ nameKey: Schema.String }),
      execute: ({ id, before }) => sql`
        select name_key from competition_players
        where competition_id = ${id}
          and next_check_at < ${before}
          and not is_excluded
      `,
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

  return {
    findDue,
    lock,
    moveTimes,
    saveStage,
    findMembers,
    findKeys,
    planChecks,
    findOverdue,
    settle,
  };
});
