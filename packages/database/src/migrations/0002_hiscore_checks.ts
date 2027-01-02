import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // A sync locks them in this order, and the next migration needs accounts too.
  // The other way around, they can wait for each other.
  yield* sql`LOCK TABLE accounts IN SHARE MODE`;
  yield* sql`ALTER TABLE hiscore_checks ADD COLUMN kill_reports jsonb`;
  yield* sql`ALTER TABLE hiscore_checks ADD COLUMN xp_known_at timestamp`;
});
