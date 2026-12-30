import { NodeServices } from "@effect/platform-node";
import { assert, describe, layer } from "@effect/vitest";
import { Context, Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";
import { fileURLToPath } from "node:url";
import { inject } from "vitest";

import { Database } from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import * as Bundle from "./Bundle.ts";
import { Copies } from "./Copies.ts";
import type { Request } from "./Side.ts";
import * as TwinLayer from "./Twin.ts";
import { Twin } from "./Twin.ts";

const APP = fileURLToPath(new URL("./testing/app", import.meta.url));

/** The data that both sides get a copy of. */
const makeCleanDatabase = Effect.gen(function* () {
  const url = new URL(yield* Postgres.url);
  yield* Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      insert into accounts (id, username, account_type, updated_at)
      values ('known', 'Known', 0, '2026-01-14 18:00')
    `;
  }).pipe(
    Effect.provide(Database.layer(Redacted.make(url.href))),
    Effect.scoped,
  );
  const run = (statement: string) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql.unsafe(statement).unprepared;
    }).pipe(
      Effect.provide(Database.layer(Redacted.make(inject("postgresUrl")))),
    );
  yield* Effect.acquireRelease(
    run(`create database new_clean template ${url.pathname.slice(1)}`),
    () => Effect.orDie(run("drop database new_clean with (force)")),
  );
});

class App extends Context.Service<App, Bundle.Bundle>()("test/App") {}

const TestLayer = Layer.mergeAll(
  Layer.unwrap(
    Effect.as(makeCleanDatabase, Copies.layer(inject("postgresUrl"))),
  ),
  Layer.effect(App, Bundle.make(APP)),
).pipe(Layer.provideMerge(NodeServices.layer));

/** The same API on both sides, but what is planted is only in the new one. */
const compare = Effect.fnUntraced(function* <E>(
  planted: string,
  play: Effect.Effect<void, E, Twin>,
  plantedBefore = "",
) {
  const app = yield* App;
  const { worker } = app;
  const plant = (PLANTED: string): Bundle.Bundle => ({
    ...app,
    worker: { ...worker, bindings: { ...worker.bindings, PLANTED } },
  });
  return yield* Effect.gen(function* () {
    const twin = yield* Twin;
    yield* play;
    return twin.visits;
  }).pipe(
    Effect.provide(
      TwinLayer.layer({
        before: plant(plantedBefore),
        after: plant(planted),
        beforeTables: "new",
        afterTables: "new",
      }),
    ),
  );
});

const join = (name: string): Request => ({ method: "POST", path: `/${name}` });
const joinOnce = Effect.gen(function* () {
  const twin = yield* Twin;
  yield* twin.send("join", join("Alice"));
});

/** What is wrong, and how it has to be reported. */
const PLANTED = {
  "a missing row": /^row activities: missing/,
  "a row too much": /^row name_changes: extra/,
  "a changed column": /^row accounts\.username: "Alice" -> "ALICE"/,
  "an id of something else": /^kv\[\]\.value\.id: /,
  "another expiry": /^kv\[\]\.seconds: 3600 -> 7200/,
  "a key that stays": /^kv\[\]\.seconds: 3600 -> null/,
  "a missing delete": /^kv: missing "old:Alice"/,
  "another file": /^file\[\]\.bytes: /,
  "another file type":
    /^file\[\]\.metadata\.http\.contentType: "a\/b" -> "a\/c"/,
  "a double message": /^call: 2 -> 3 items/,
  "a missing message": /^call: 2 -> 1 items/,
  "messages in another order": /^call\[\]\.body\.content: /,
  "an extra call": /^call: extra "PUT https:\/\/discord\.com/,
  "a missing purge": /^call: missing "POST https:\/\/api\.cloudflare\.com/,
  "a site nobody expects": /^unexpected call: GET https:\/\/example\.com/,
  "another limit": /^rate limit\[\]\.key: "Alice" -> "all"/,
  "another answer": /^body\.name: "Alice" -> "someone"/,
  "an error in the log": /^errors in the log: 0 -> 1/,
  "work that fails": /^errors in the log: 0 -> 1/,
};

layer(TestLayer, { timeout: "60 seconds" })("Twin", (it) => {
  it.effect("the same API does the same", () =>
    Effect.gen(function* () {
      const visits = yield* compare(
        "",
        Effect.gen(function* () {
          const twin = yield* Twin;
          yield* twin.send("join", join("Alice"));
          yield* twin.send("join", join("Bob"));
          yield* twin.send("cron", { cron: "0 * * * *" });
          yield* twin.get("time", "/Alice");
        }),
      );
      assert.deepStrictEqual(
        visits.map(({ different }) => different),
        [[], [], [], []],
      );
      // Nothing is the same when nothing was seen.
      const [joined] = visits;
      assert.deepStrictEqual(joined?.did, {
        statuses: [200],
        rows: 4,
        storage: 3,
        calls: 3,
        errors: [],
      });
    }),
  );

  it.effect("new ids can be given out in another order", () =>
    Effect.gen(function* () {
      const [visit] = yield* compare("ids the other way around", joinOnce);
      assert.deepStrictEqual(visit?.different, []);
    }),
  );

  describe("finds", () => {
    for (const [planted, expected] of Object.entries(PLANTED)) {
      it.effect(planted, () =>
        Effect.gen(function* () {
          const [visit] = yield* compare(planted, joinOnce);
          const different = visit?.different ?? [];
          assert.match(different.join("\n"), new RegExp(expected.source, "m"));
        }),
      );
    }
  });

  it.effect("a call to an unknown site is wrong on both sides too", () =>
    Effect.gen(function* () {
      const planted = "a site nobody expects";
      const [visit] = yield* compare(planted, joinOnce, planted);
      assert.deepStrictEqual(visit?.different, [
        "unexpected call: GET https://example.com/",
        "unexpected call: GET https://example.com/",
      ]);
    }),
  );

  it.effect("a scenario that isn't answered as expected is wrong", () =>
    Effect.gen(function* () {
      const [visit] = yield* compare(
        "",
        Effect.gen(function* () {
          const twin = yield* Twin;
          yield* twin.send("throws", { method: "GET", path: "/throws" });
        }),
      );
      assert.deepStrictEqual(visit?.different, [
        "scenario: expected 200, got 500",
      ]);
      assert.deepStrictEqual(visit?.did.errors, ["Not caught: Error: Oh no"]);
    }),
  );

  it.effect("moves the clock of the worker, the database and storage", () =>
    Effect.gen(function* () {
      const read = Effect.gen(function* () {
        const twin = yield* Twin;
        return (yield* twin.get("time", "/Alice")).body;
      });
      const bodies: Array<unknown> = [];
      yield* compare(
        "",
        Effect.gen(function* () {
          const twin = yield* Twin;
          yield* twin.send("join", join("Alice"));
          bodies.push(yield* read);
          yield* twin.later("1 hour");
          bodies.push(yield* read);
        }),
      );
      assert.deepStrictEqual(bodies, [
        {
          worker: "2026-01-15T12:00:01.123Z",
          database: {
            now: "2026-01-15 12:00:01.123456+00",
            today: "2026-01-15",
          },
          saved: '{"id":"7e570001-7e57-4e57-8e57-7e577e577e57"}',
        },
        {
          worker: "2026-01-15T13:00:01.123Z",
          database: {
            now: "2026-01-15 13:00:01.123456+00",
            today: "2026-01-15",
          },
          saved: null,
        },
      ]);
    }),
  );
});
