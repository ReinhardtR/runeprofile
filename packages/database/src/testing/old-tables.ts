import { Effect, FileSystem, Path } from "effect";
import { SqlClient } from "effect/sql";
import { fileURLToPath } from "node:url";

/** Makes the tables like the old code did, with all its migrations. */
export const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const sql = yield* SqlClient.SqlClient;
  const runStatement = (statement: string) => sql.unsafe(statement).unprepared;
  const directory = fileURLToPath(
    new URL("../../../db/drizzle", import.meta.url),
  );
  const files = yield* fs.readDirectory(directory);
  for (const file of files.filter((name) => name.endsWith(".sql")).sort()) {
    const text = yield* fs.readFileString(path.join(directory, file));
    const run = Effect.forEach(
      text.split("--> statement-breakpoint"),
      runStatement,
      { discard: true },
    );
    // An index can't be made concurrently in a transaction, a lock needs one.
    yield* /concurrently/i.test(text) ? run : sql.withTransaction(run);
  }
});
