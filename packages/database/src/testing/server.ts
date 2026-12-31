import { Effect } from "effect";
import EmbeddedPostgres from "embedded-postgres";
import { rmSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const freePort = Effect.callback<number>((resume) => {
  const server = createServer();
  server.listen(0, () => {
    const address = server.address();
    server.close(() =>
      resume(
        address !== null && typeof address === "object"
          ? Effect.succeed(address.port)
          : Effect.die("No free port"),
      ),
    );
  });
});

/** A new one, of the version production has. Its files go when it stops. */
export const start = Effect.gen(function* () {
  const port = yield* freePort;
  const databaseDir = yield* Effect.promise(() =>
    mkdtemp(join(tmpdir(), "runeprofile-postgres-")),
  );
  // With Ctrl+C it is stopped, but nobody waits for that to be done.
  process.once("exit", () => {
    rmSync(databaseDir, { recursive: true, force: true, maxRetries: 5 });
  });
  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password: "postgres",
    persistent: false,
    initdbFlags: [
      "--encoding=UTF8",
      "--locale=C",
      "--locale-provider=icu",
      "--icu-locale=en-US",
    ],
    postgresFlags: [
      "-c",
      "fsync=off",
      "-c",
      "synchronous_commit=off",
      "-c",
      "full_page_writes=off",
      "-c",
      "max_connections=300",
      "-c",
      "timezone=UTC",
    ],
    onLog: () => {},
  });
  yield* Effect.promise(() => server.initialise());
  yield* Effect.promise(() => server.start());
  return {
    url: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
    stop: () => server.stop(),
  };
});
