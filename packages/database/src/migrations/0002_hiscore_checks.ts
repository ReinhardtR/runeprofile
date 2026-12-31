import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`ALTER TABLE hiscore_checks ADD COLUMN kill_reports jsonb`;
  yield* sql`ALTER TABLE hiscore_checks ADD COLUMN xp_known_at timestamp`;
});
