import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

const Ids = Schema.Array(Schema.String);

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
          activity_ids = hiscore_checks.activity_ids || excluded.activity_ids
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

  const forgetRaised = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (id) => sql`
        update hiscore_checks set raised_from = null, activity_ids = '{}'
        where account_id = ${id}
      `,
    }),
    Effect.orDie,
  );

  const removeActivities = flow(
    SqlSchema.void({
      Request: Schema.Struct({ accountId: AccountId, ids: Ids }),
      execute: ({ accountId, ids }) => sql`
        delete from activities
        where id = any(${ids}::text[]) and account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** Lower than it was too, unlike the ones that syncs use. */
  const replaceXp = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        xp: Schema.Array(Schema.Int),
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

  return {
    saveRaised,
    findRaisedFrom,
    forgetRaised,
    removeActivities,
    replaceXp,
    replaceHighestKillCounts,
  };
});
