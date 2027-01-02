import { Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { inject } from "vitest";

import * as Database from "../database.ts";
import { TEMPLATE, urlOf } from "./urls.ts";

declare module "vitest" {
  export interface ProvidedContext {
    readonly postgresUrl: string;
  }
}

// Timeouts run on Effect's clock, which a test can move.
const clientLayer = (url: string) =>
  Database.layer(Redacted.make(url), {
    idleTimeout: "Infinity",
    connectTimeout: "Infinity",
  });

const execute = (statement: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql.unsafe(statement).unprepared;
  }).pipe(Effect.provide(clientLayer(inject("postgresUrl"))), Effect.orDie);

const newDatabase = (options: string) =>
  Effect.acquireRelease(
    Effect.gen(function* () {
      const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
      yield* execute(`create database ${name} ${options}`);
      return name;
    }),
    (name) => execute(`drop database if exists ${name} with (force)`),
  ).pipe(Effect.map((name) => urlOf(inject("postgresUrl"), name)));

/** An empty database with all migrations, for one suite. */
export const url = newDatabase(`template ${TEMPLATE}`);

/** One without any tables. */
export const emptyUrl = newDatabase("");

export const layer = Layer.unwrap(Effect.map(url, clientLayer));
