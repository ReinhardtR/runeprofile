import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // Competitions still need to know who was on it.
  yield* sql`ALTER TABLE clan_rosters ADD COLUMN undone_at timestamp`;
});
