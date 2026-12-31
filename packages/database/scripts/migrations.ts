// The migrations of the database in DATABASE_URL:
//
//   check       what it had, and how its tables differ from what they should be.
//               Changes nothing.
//   take-over   once, for a database that the old code made
//   run         those it hasn't had yet
import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Console, Effect, Redacted, Schema } from "effect";
import { Command } from "effect/cli";
import { SqlClient } from "effect/sql";

import * as Database from "../src/database.ts";
import * as Migrations from "../src/migrations.ts";
import * as TakeOver from "../src/take-over.ts";
import * as PostgresServer from "../src/testing/server.ts";

class NotTheSame extends Schema.TaggedError<NotTheSame>()("NotTheSame", {
  message: Schema.String,
}) {}

const onDatabase = <A, E>(work: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.gen(function* () {
    const url = yield* Config.Redacted("DATABASE_URL");
    const { host, pathname } = new URL(Redacted.value(url));
    yield* Console.log(`On ${host}${pathname}`);
    return yield* work.pipe(
      Effect.provide(Database.layer(url, { maxConnections: 1 })),
    );
  });

/** The tables of a new Postgres on this computer, after these migrations. */
const tablesAfter = <A, E>(migrate: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const { url } = yield* Effect.acquireRelease(
        PostgresServer.start,
        (server) => Effect.promise(server.stop),
      );
      return yield* Effect.andThen(migrate, TakeOver.tables).pipe(
        Effect.provide(Database.layer(Redacted.make(url))),
      );
    }),
  );

const print = (title: string, lines: ReadonlyArray<string>) =>
  lines.length === 0
    ? Effect.void
    : Console.log(
        [`${title}:`, ...lines.map((line) => `  ${line}`)].join("\n"),
      );

const check = onDatabase(
  Effect.gen(function* () {
    const recorded = yield* TakeOver.recorded;
    const isNew = recorded.length === 0;
    if (isNew) yield* Console.log("Nobody kept track of its migrations");
    yield* print(
      "It had",
      recorded.map(({ name }) => name),
    );
    const { missing, extra, accepted, otherTables } = TakeOver.differencesWith(
      yield* tablesAfter(isNew ? Migrations.runBaseline : Migrations.run),
      yield* TakeOver.tables,
    );
    yield* print("Other tables, that we leave alone", otherTables);
    yield* print("Extra, but known", accepted);
    yield* print("Missing", missing);
    yield* print("Extra", extra);
    if (missing.length + extra.length > 0) {
      return yield* new NotTheSame({ message: "Its tables are different" });
    }
    yield* Console.log(
      isNew
        ? "It has what the first migration makes: take-over can run"
        : "It has what all migrations make",
    );
  }),
);

const takeOver = onDatabase(
  Effect.gen(function* () {
    const expected = yield* tablesAfter(Migrations.runBaseline);
    const isTakenOver = yield* TakeOver.takeOver(expected).pipe(
      Effect.tapErrorTag("OtherTables", ({ missing, extra }) =>
        Effect.andThen(print("Missing", missing), print("Extra", extra)),
      ),
      Effect.catchTag("OtherTables", () =>
        Effect.fail(
          new NotTheSame({
            message: "Its tables are different, so nothing was changed",
          }),
        ),
      ),
    );
    yield* Console.log(
      isTakenOver
        ? `Recorded ${Migrations.BASELINE}`
        : "It was taken over before, so nothing was changed",
    );
  }),
);

const run = onDatabase(
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const done = yield* sql.withTransaction(
      Effect.gen(function* () {
        // Whoever comes after a migration that waits, waits for it too.
        yield* sql`set local lock_timeout = '3s'`;
        return yield* Migrations.run;
      }),
    );
    if (done.length === 0) yield* Console.log("There was nothing to run");
    yield* print(
      "Done",
      done.map(([, name]) => name),
    );
  }),
);

Command.make("migrations").pipe(
  Command.withSubcommands([
    Command.make("check", {}, () => check),
    Command.make("take-over", {}, () => takeOver),
    Command.make("run", {}, () => run),
  ]),
  Command.run({ version: "0.0.0" }),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
