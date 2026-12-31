// `pnpm dev`: the site and its API in one Vite, on a new Postgres with made-up
// players. Nothing of it is there anymore once it stops.
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect, Redacted } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { createServer } from "vite";

import { Database, Migrations } from "@runeprofile/database";
import * as PostgresServer from "@runeprofile/database/testing/server";

import { SITE } from "./steps.ts";

/** The made-up players have been playing for weeks, on a clock that moves. */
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
      createServer({
        server: { port: Number(new URL(SITE).port), strictPort: true },
      }),
    ),
    (vite) => Effect.promise(() => vite.close()),
  );
  yield* Effect.promise(() => vite.listen());
  yield* HttpClient.get(`${SITE}/api/local/players`).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
  );
  yield* Console.log(`
  ${SITE}                    the front page
  ${SITE}/Example            plays a lot, supports us and owns a clan
  ${SITE}/Ex%20New           just made a profile
  ${SITE}/clan/The%20Pax
  ${SITE}/group/Example%20Grp
  ${SITE}/api/local/login              to change how Example looks
  ${SITE}/api/local/login?page=clan    and their clan's page
`);
  return yield* Effect.never;
});

dev.pipe(
  Effect.scoped,
  Effect.provide(FetchHttpClient.layer),
  NodeRuntime.runMain,
);
