import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { KillReport } from "@runeprofile/domain/boss-progress";

const Ids = Schema.Array(Schema.String);
const Milestone = Schema.Struct({ boss: Schema.String, kc: Schema.Finite });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** The first time counts for the day: there can be more than one of these. */
  const saveRaised = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        from: Schema.String,
        activityIds: Ids,
      }),
      execute: ({ accountId, from, activityIds }) => sql`
        insert into hiscore_checks (account_id, raised_from, activity_ids)
        values (${accountId}, ${from}, ${activityIds}::text[])
        on conflict (account_id) do update set
          raised_from = coalesce(hiscore_checks.raised_from, excluded.raised_from),
          activity_ids = hiscore_checks.activity_ids || excluded.activity_ids,
          kill_reports = case
            when hiscore_checks.raised_from is not null
              then hiscore_checks.kill_reports
          end
      `,
    }),
    Effect.orDie,
  );

  /** The day of the last numbers from the plugin, when there are others now. */
  const findRaisedFrom = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ day: Schema.String }),
      execute: (id) => sql`
        select raised_from::text as day from hiscore_checks
        where account_id = ${id} and raised_from is not null
      `,
    }),
    Effect.orDie,
  );

  /** The daily plan gives who was on hold a turn again. */
  const forgetRaised = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`
        update hiscore_checks set
          raised_from = null,
          activity_ids = '{}',
          kill_reports = null,
          xp_known_at = null,
          next_check_at = case
            when isfinite(next_check_at) and misses >= 0 then next_check_at
          end,
          misses = case
            when isfinite(next_check_at) and misses >= 0 then misses else 0
          end
        where account_id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const saveKillReports = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        reports: Schema.fromJsonString(Schema.Array(KillReport)),
      }),
      execute: ({ accountId, reports }) => sql`
        update hiscore_checks set kill_reports = ${reports}
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** Gives the kill milestones among them. */
  const removeActivities = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId, ids: Ids }),
      Result: Milestone,
      execute: ({ accountId, ids }) => sql`
        with removed as (
          delete from activities
          where id = any(${ids}::text[]) and account_id = ${accountId}
          returning type, data
        )
        select data->>'boss' as boss, (data->>'kc')::int as kc
        from removed where type = 'kc_milestone'
      `,
    }),
    Effect.orDie,
  );

  /** Lower than it was too, unlike the ones that syncs use. */
  const replaceXp = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        xp: Schema.Array(Schema.NullOr(Schema.Int)),
      }),
      execute: ({ accountId, xp }) => sql`
        update player_skills set xp = ${xp}::int[]
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  const replaceHighestKillCounts = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        killCounts: Schema.fromJsonString(
          Schema.Record(Schema.String, Schema.Finite),
        ),
      }),
      execute: ({ accountId, killCounts }) => sql`
        update boss_records set highest_kill_counts = ${killCounts}
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** That a player has, of this day or later. */
  const findKillMilestones = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({ accountId: AccountId, since: Schema.String }),
      Result: Milestone,
      execute: ({ accountId, since }) => sql`
        select data->>'boss' as boss, (data->>'kc')::int as kc
        from activities
        where account_id = ${accountId}
          and type = 'kc_milestone'
          and created_at >= ${since}::date
      `,
    }),
    Effect.orDie,
  );

  return {
    findKillMilestones,
    saveRaised,
    findRaisedFrom,
    forgetRaised,
    saveKillReports,
    removeActivities,
    replaceXp,
    replaceHighestKillCounts,
  };
});
