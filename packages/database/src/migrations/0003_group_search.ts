import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  yield* sql`
    CREATE INDEX accounts_group_name_pattern_index ON accounts USING btree (lower(group_name) text_pattern_ops)
  `;
});
