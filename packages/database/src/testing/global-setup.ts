import { Effect, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import type { TestProject } from "vitest/node";

import * as Database from "../database.ts";
import * as Migrations from "../migrations.ts";
import * as PostgresServer from "./server.ts";
import { TEMPLATE, urlOf } from "./urls.ts";

const execute = (url: string, statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.unsafe(statement).unprepared;
  }).pipe(Effect.provide(Database.layer(Redacted.make(url))));

/**
 * One Postgres for the whole run. Every suite gets its own copy of the migrated
 * database: see `postgres.ts`.
 */
export const setup = async (project: TestProject) => {
  const { url, stop } = await Effect.runPromise(PostgresServer.start);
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
  return stop;
};
