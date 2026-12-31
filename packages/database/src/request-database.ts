import * as PgClient from "@effect/sql-pg/PgClient";
import {
  Context,
  Effect,
  Layer,
  Predicate,
  type Redacted,
  Schedule,
  Scope,
  String,
} from "effect";
import { Reactivity } from "effect/reactivity";
import { SqlClient, type SqlConnection, SqlError, Statement } from "effect/sql";

import { options } from "./database.ts";

const CurrentClient = Context.Reference<
  Effect.Effect<SqlClient.SqlClient, SqlError.SqlError>
>("runeprofile/CurrentClient", {
  defaultValue: () => Effect.die("There is no request to connect for"),
});

/**
 * For the context of a request. Connects when its first query runs, and
 * disconnects when the scope closes.
 */
export const forRequest = (
  url: Redacted.Redacted,
): Effect.Effect<Context.Context<never>, never, Scope.Scope> =>
  Effect.flatMap(Effect.scope, (scope) =>
    PgClient.make({
      ...options,
      maxConnections: 5,
      // Transactions that wait for each other's connection would wait forever.
      acquireTimeout: "10 seconds",
      // A database that restarts is gone for a moment. This is 3 seconds in all.
      connectRetrySchedule: Schedule.exponential("50 millis").pipe(
        Schedule.upTo({ times: 6 }),
      ),
      url,
    }).pipe(
      Effect.provideServiceEffect(Reactivity.Reactivity, Reactivity.make),
      Scope.provide(scope),
      Effect.cached,
      Effect.map((client) => Context.make(CurrentClient, client)),
    ),
  );

/**
 * Nothing from outside can stop the end of a transaction, so without a limit a
 * server that goes silent there keeps the request forever.
 */
const giveUpInTime = <A>(control: Effect.Effect<A, SqlError.SqlError>) =>
  control.pipe(
    Effect.interruptible,
    Effect.timeoutOrElse({
      duration: "5 seconds",
      orElse: () =>
        Effect.fail(
          new SqlError.SqlError({
            reason: new SqlError.StatementTimeoutError({
              message: "The transaction didn't end in time",
              operation: "transaction",
              cause: undefined,
            }),
          }),
        ),
    }),
  );

const rollback = (connection: SqlConnection.Connection) =>
  connection
    .executeUnprepared("ROLLBACK", [], undefined)
    .pipe(giveUpInTime, Effect.ignore);

/** Postgres rolls back when a query in the transaction failed. */
const commit = (connection: SqlConnection.Connection) =>
  connection.executeRaw("COMMIT", []).pipe(
    giveUpInTime,
    Effect.filterOrFail(
      (result) =>
        !Predicate.hasProperty(result, "command") ||
        result.command !== "ROLLBACK",
      () =>
        new SqlError.SqlError({
          reason: new SqlError.UnknownError({
            message: "The transaction was rolled back",
            operation: "commit",
            cause: undefined,
          }),
        }),
    ),
    Effect.asVoid,
  );

/**
 * On Workers a connection can't outlive the request that opened it, while our
 * services are made once. So this client exists without a connection, and every
 * query takes one from the request it runs in.
 */
export const layer = Layer.effect(
  SqlClient.SqlClient,
  SqlClient.make({
    driver: "pg",
    acquirer: Effect.flatMap(CurrentClient, (connect) =>
      Effect.flatMap(connect, (client) => client.reserve),
    ),
    compiler: PgClient.makeCompiler(String.camelToSnake, false),
    transformRows: Statement.defaultTransforms(String.snakeToCamel, false)
      .array,
    spanAttributes: [["db.system.name", "postgresql"]],
    prepareTransactionControls: true,
    // As in PgClient. Without `restore` a time limit can't end it.
    begin: (connection, statement, restore) =>
      restore(
        statement === undefined
          ? connection.execute("BEGIN", [], undefined)
          : connection.executeUnprepared(statement, [], undefined),
      ),
    commit,
    // Fails only when the connection is gone, and Postgres has rolled back then.
    // The error to see is the one that got us here.
    rollback,
    releaseSavepoint: (name) => `RELEASE SAVEPOINT ${name}`,
    onCommitFailure: rollback,
  }),
).pipe(Layer.provide(Reactivity.layer));
