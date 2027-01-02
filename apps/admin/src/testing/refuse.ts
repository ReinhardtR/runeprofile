import { Effect } from "effect";
import { SqlClient } from "effect/sql";

/** Makes the database fail at this, for what goes wrong halfway. */
export const refuse = Effect.fnUntraced(function* (
  table: string,
  event: string,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    create function refuse() returns trigger language plpgsql
    as $$ begin raise exception 'gone'; end $$
  `;
  yield* sql`
    create trigger refuse before ${sql.literal(event)} on ${sql(table)}
    for each row execute function refuse()
  `;
});
