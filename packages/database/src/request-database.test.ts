import { assert, layer } from "@effect/vitest";
import { Array, Context, Effect, Exit, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import * as RequestDatabase from "./request-database.ts";
import * as Postgres from "./testing/postgres.ts";
import { stallable } from "./testing/stallable.ts";

class Url extends Context.Service<Url, string>()("test/Url") {}

/** Runs like a handler does: the client is older than the request. */
const inRequest = <A, E, R>(handle: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const context = yield* RequestDatabase.forRequest(
      Redacted.make(yield* Url),
    );
    return yield* Effect.provide(handle, context);
  }).pipe(Effect.scoped);

layer(Layer.mergeAll(RequestDatabase.layer, Layer.effect(Url, Postgres.url)))(
  "RequestDatabase",
  (it) => {
    it.effect("connects for the request that runs the query", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const processId = sql`select pg_backend_pid() as process_id`;

        const [first] = yield* inRequest(processId);
        const [second] = yield* inRequest(processId);

        assert.property(first, "processId");
        assert.notDeepEqual(first, second);
      }),
    );

    it.effect("runs the queries of a request at the same time", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const slow = sql<{ processId: number }>`
        select pg_backend_pid() as process_id from pg_sleep(0.05)
      `;
        const rows = yield* inRequest(
          Effect.all([slow, slow, slow], { concurrency: "unbounded" }),
        );
        const processes = rows.flat().map(({ processId }) => processId);
        assert.strictEqual(new Set(processes).size, 3);
      }),
    );

    it.effect("keeps a transaction together, or undoes all of it", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const saveKey = (id: string) => sql`
        insert into api_keys (id, key_hash, name) values (${id}, ${id}, 'Test')
      `;
        const saved = Effect.map(
          sql<{ id: string }>`select id from api_keys order by id`,
          (rows) => rows.map(({ id }) => id),
        );

        yield* inRequest(
          sql.withTransaction(Effect.andThen(saveKey("one"), saveKey("two"))),
        );
        yield* inRequest(
          sql.withTransaction(
            Effect.andThen(saveKey("three"), Effect.fail("no")),
          ),
        ).pipe(Effect.exit);

        // Postgres turns this commit into a rollback without an error.
        const swallowed = yield* inRequest(
          sql.withTransaction(
            Effect.andThen(saveKey("four"), Effect.ignore(saveKey("one"))),
          ),
        ).pipe(Effect.exit);

        assert.isTrue(Exit.isFailure(swallowed));
        assert.deepStrictEqual(yield* inRequest(saved), ["one", "two"]);
      }),
    );

    it.effect("still says what went wrong when the connection is gone", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const loseConnection = Effect.ignore(
          sql`select pg_terminate_backend(pg_backend_pid())`,
        );
        const error = yield* inRequest(
          sql.withTransaction(
            Effect.andThen(loseConnection, Effect.fail("not found")),
          ),
        ).pipe(Effect.flip);
        assert.strictEqual(error, "not found");
      }),
    );

    it.effect("connects again when the server hangs up", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const { url, refuse } = yield* stallable(yield* Url);
        const query = sql`select 1 as one`;
        const twice = Effect.all([query, query], { concurrency: "unbounded" });

        yield* refuse(3);
        const rows = yield* inRequest(twice).pipe(
          Effect.provideService(Url, url),
        );
        assert.deepStrictEqual(rows, [[{ one: 1 }], [{ one: 1 }]]);
      }).pipe(TestClock.withLive),
    );

    it.effect(
      "stops a transaction that can't begin",
      () =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const { url, stall } = yield* stallable(yield* Url);
          const beginInSilence = Effect.gen(function* () {
            yield* sql`select 1`;
            yield* stall;
            return yield* sql.withTransaction(Effect.void);
          });
          const error = yield* inRequest(
            Effect.timeout(beginInSilence, "200 millis"),
          ).pipe(Effect.provideService(Url, url), Effect.flip);
          assert.strictEqual(error._tag, "TimeoutError");
        }).pipe(TestClock.withLive),
      15_000,
    );

    it.effect.each([
      { how: "saving", outcome: Effect.void, tag: "SqlError" },
      {
        how: "undoing",
        outcome: Effect.fail({ _tag: "NotFound" }),
        tag: "NotFound",
      },
    ])(
      "stops $how a transaction when the server goes silent",
      ({ outcome, tag }) =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const { url, stall } = yield* stallable(yield* Url);
          const error = yield* inRequest(
            sql.withTransaction(
              sql`select 1`.pipe(
                Effect.andThen(stall),
                Effect.andThen(outcome),
              ),
            ),
          ).pipe(Effect.provideService(Url, url), Effect.flip);
          assert.strictEqual(error._tag, tag);
        }).pipe(TestClock.withLive),
      25_000,
    );

    it.effect("undoes a transaction that runs out of time", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const [row] = yield* inRequest(
          Effect.gen(function* () {
            yield* sql`
              insert into api_keys (id, key_hash, name)
              values ('late', 'late', 'Test')
            `.pipe(
              Effect.andThen(sql`select pg_sleep(5)`),
              sql.withTransaction,
              Effect.timeoutOption("200 millis"),
            );
            return yield* sql`select id from api_keys where id = 'late'`;
          }),
        );
        assert.isUndefined(row);
      }).pipe(TestClock.withLive),
    );

    it.effect(
      "gives up on transactions that wait for each other's connection",
      () =>
        Effect.gen(function* () {
          const sql = yield* SqlClient.SqlClient;
          const greedy = sql.withTransaction(
            Effect.andThen(
              sql`select pg_sleep(0.1)`,
              Effect.scoped(sql.reserve),
            ),
          );
          const exit = yield* inRequest(
            Effect.all(
              Array.makeBy(5, () => greedy),
              {
                concurrency: "unbounded",
              },
            ),
          ).pipe(Effect.exit);
          assert.isTrue(Exit.isFailure(exit));
        }).pipe(TestClock.withLive),
      15_000,
    );

    it.effect("doesn't work outside a request", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        const exit = yield* Effect.exit(sql`select 1`);
        assert.isTrue(Exit.hasDies(exit));
      }),
    );
  },
);
