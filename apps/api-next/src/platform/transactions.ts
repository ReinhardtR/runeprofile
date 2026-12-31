import { type Cause, Effect } from "effect";
import { SqlClient, SqlError } from "effect/sql";

const LOST_RACES = new Set(["UniqueViolation", "DeadlockError"]);

/**
 * Someone else took the name, or players wait for each other. Then Postgres
 * ends one of them, which can also be a third who had nothing to do with it.
 */
const isLostRace = (cause: Cause.Cause<unknown>) =>
  cause.reasons.some(
    (reason) =>
      reason._tag === "Die" &&
      SqlError.isSqlError(reason.defect) &&
      LOST_RACES.has(reason.defect.reason._tag),
  );

/** Saves everything or nothing, and tries again when it lost a race. */
export const make = Effect.map(
  SqlClient.SqlClient,
  (sql) =>
    <A, E, R>(work: Effect.Effect<A, E, R>) =>
      work.pipe(
        sql.withTransaction,
        Effect.catchTag("SqlError", Effect.die),
        Effect.sandbox,
        Effect.retry({ times: 3, while: isLostRace }),
        Effect.catch(Effect.failCause),
      ),
);
