// `pnpm dev`: the admin and the API in one Vite, on a new Postgres with made-up
// players. Everyone gets in, and nothing of it is there anymore once it stops.
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect, Redacted } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { createServer } from "vite";

import { Database, Migrations } from "@runeprofile/database";
import * as PostgresServer from "@runeprofile/database/testing/server";

import { makeUp } from "./made-up.ts";

const PORT = 3004;
const ADMIN = `http://localhost:${PORT}`;

/** As in apps/site: the made-up players need a clock that moves. */
const addClock = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`create table local_clock (now timestamptz)`;
  yield* sql`insert into local_clock values (null)`;
  for (const name of ["now", "statement_timestamp"]) {
    yield* sql.unsafe(`
      create function public.${name}() returns timestamptz language sql stable
      as 'select coalesce(now, pg_catalog.${name}()) from local_clock'
    `);
  }
  yield* sql`alter database postgres set search_path = public, pg_catalog`;
});

const dev = Effect.gen(function* () {
  const { url } = yield* Effect.acquireRelease(PostgresServer.start, (server) =>
    Effect.promise(server.stop),
  );
  const onDatabase = Effect.provide(Database.layer(Redacted.make(url)));
  yield* onDatabase(addClock);
  yield* onDatabase(Migrations.run);

  process.env["LOCAL_DATABASE"] = url;
  const vite = yield* Effect.acquireRelease(
    Effect.promise(() =>
      createServer({ server: { port: PORT, strictPort: true } }),
    ),
    (vite) => Effect.promise(() => vite.close()),
  );
  yield* Effect.promise(() => vite.listen());
  yield* HttpClient.get(`${ADMIN}/local/players`).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
  );
  yield* onDatabase(makeUp(ADMIN));
  yield* Console.log(`\n  ${ADMIN}\n`);
  return yield* Effect.never;
});

dev.pipe(
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  NodeRuntime.runMain,
);
