import { Effect } from "effect";
import type { SqlClient } from "effect/sql";

/** Saves everything or nothing. A database that is down is nobody's fault. */
export const transaction =
  (sql: SqlClient.SqlClient) =>
  <A, E, R>(work: Effect.Effect<A, E, R>) =>
    Effect.catchTag(sql.withTransaction(work), "SqlError", Effect.die);
