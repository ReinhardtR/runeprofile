import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";
import { BossProgress } from "@runeprofile/domain/boss-progress";

const Records = Schema.fromJsonString(BossProgress.fields.killCounts);

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const save = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        accountId: AccountId,
        killCounts: Records,
        personalBests: Records,
        highestKillCounts: Schema.NullOr(Records),
      }),
      execute: (records) => sql`
        insert into boss_records ${sql.insert(records)}
        on conflict (account_id) do update set
          kill_counts = excluded.kill_counts,
          personal_bests = excluded.personal_bests,
          highest_kill_counts = excluded.highest_kill_counts,
          updated_at = now()
      `,
    }),
    Effect.orDie,
  );

  return { save };
});
