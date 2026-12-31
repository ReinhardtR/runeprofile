import { assert, layer } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock, TestConsole } from "effect/testing";

import { Postgres } from "@runeprofile/database/testing";

import { asRequest } from "../testing/request.ts";
import { Background } from "./background.ts";

layer(Postgres.layer)("Background", (it) => {
  it.effect("isn't part of the transaction that starts it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const processId = sql<{ processId: number }>`
        select pg_backend_pid() as process_id
      `;
      const { answer } = yield* asRequest(
        Effect.gen(function* () {
          const background = yield* Background;
          const other = yield* Deferred.make<unknown>();
          yield* background.run(
            "Looking",
            Effect.flatMap(processId, (rows) => Deferred.succeed(other, rows)),
          );
          return {
            transaction: yield* processId,
            background: yield* Deferred.await(other),
          };
        }).pipe(sql.withTransaction),
      );
      assert.notDeepEqual(answer.background, answer.transaction);
    }),
  );

  it.effect("starts more work of its own", () =>
    Effect.gen(function* () {
      const done: Array<string> = [];
      yield* asRequest(
        Effect.gen(function* () {
          const background = yield* Background;
          yield* background.run(
            "First",
            Effect.flatMap(Background, (background) =>
              background.run(
                "Second",
                Effect.sync(() => done.push("second")),
              ),
            ),
          );
        }),
      );
      assert.deepStrictEqual(done, ["second"]);
    }),
  );

  it.effect("stops all that is left in time, and says what", () =>
    Effect.gen(function* () {
      const waitLonger = Effect.flatMap(Background, (background) =>
        background.run("Waiting longer", Effect.never),
      );
      const request = yield* asRequest(
        Effect.flatMap(Background, (background) =>
          background.run(
            "Waiting",
            Effect.andThen(Effect.sleep("15 seconds"), waitLonger),
          ),
        ),
      ).pipe(Effect.forkChild);
      yield* TestClock.adjust("24 seconds");
      yield* Fiber.join(request);
      const [line] = yield* TestConsole.errorLines;
      assert.propertyVal(line, "message", "Waiting longer took too long");
    }),
  );
});
