import { Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import EmbeddedPostgres from "embedded-postgres";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";

import * as Database from "../Database.ts";
import * as Migrations from "../Migrations.ts";
import { TEMPLATE, urlOf } from "./urls.ts";

declare module "vitest" {
  export interface ProvidedContext {
    readonly postgresUrl: string;
  }
}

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

const execute = (url: string, statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.unsafe(statement).unprepared;
  }).pipe(Effect.provide(Database.layer(Redacted.make(url))));

/**
 * One real Postgres, the version production has, for the whole run. Every suite
 * gets its own copy of the migrated database: see `Postgres.ts`.
 */
export const setup = async (project: TestProject) => {
  const port = await Effect.runPromise(freePort);
  const server = new EmbeddedPostgres({
    databaseDir: await mkdtemp(join(tmpdir(), "runeprofile-postgres-")),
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
  await server.initialise();
  await server.start();

  const url = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`;
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* execute(url, `create database ${TEMPLATE}`);
      yield* Migrations.run.pipe(
        Effect.provide(Database.layer(Redacted.make(urlOf(url, TEMPLATE)))),
      );
      yield* execute(url, `alter database ${TEMPLATE} is_template true`);
    }),
  );
  project.provide("postgresUrl", url);
  return () => server.stop();
};
