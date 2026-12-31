import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Option, Path } from "effect";
import { SqlClient } from "effect/sql";

import { Postgres, insert } from "@runeprofile/database/testing";
import {
  FRONTPAGE_EVENT,
  type FrontpageEvent,
} from "@runeprofile/runescape/frontpage-event";

import { Kv } from "../platform/kv.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { accountIdOf, insertMember } from "../testing/rows.ts";
import { EventLeaderboards } from "./event-leaderboards.ts";
import * as MetricsSql from "./metrics-sql.ts";

const PET = 200;
const [BOW, STAFF, SHIELD] = [100, 101, 102];
const OTHER = 999;

const EVENT: FrontpageEvent = {
  name: "Test Event",
  clogItemIds: [PET, BOW, STAFF, SHIELD],
  purpleItemIds: [BOW, STAFF, SHIELD],
  launchesAt: null,
};

const testLayer = (event: FrontpageEvent | null) =>
  EventLeaderboards.layer(event).pipe(
    Layer.provideMerge(Layer.suspend(() => Kv.layer(memoryKv().namespace))),
    Layer.provideMerge(Postgres.layer),
  );
const onOwnDatabase = Effect.provide(testLayer(EVENT));

const insertOwner = Effect.fnUntraced(function* (
  username: string,
  items: Record<number, number>,
  at = "2026-11-01 00:00:00",
) {
  yield* insertMember(username);
  yield* insert("player_items", {
    accountId: accountIdOf(username),
    ids: Object.keys(items),
    quantities: Object.values(items),
    loggedAt: Object.keys(items).map(() => at),
  });
});

const countAndRead = Effect.gen(function* () {
  const eventLeaderboards = yield* EventLeaderboards;
  yield* eventLeaderboards.recount;
  const { answer } = yield* asRequest(eventLeaderboards.get);
  return yield* Effect.fromOption(answer.counted).pipe(Effect.orDie);
});

describe("the leaderboards of the event", () => {
  it.effect("rank by different items, and by how many in all", () =>
    Effect.gen(function* () {
      yield* insertOwner("Collector", { [STAFF]: 1, [PET]: 1, [BOW]: 1 });
      yield* insertOwner("Farmer", { [BOW]: 7, [OTHER]: 50 });
      yield* insertOwner("Pet only", { [PET]: 1 }, "2026-11-02 00:00:00");
      yield* insertOwner("Other", { [OTHER]: 9 });
      yield* insertOwner("Empty", { [BOW]: 0 });
      yield* insertOwner("Cheater", { [BOW]: 99 });
      yield* insert("bans", {
        accountId: accountIdOf("Cheater"),
        username: "Cheater",
        reason: "Cheating",
      });

      const { clog, purples } = yield* countAndRead;
      assert.deepStrictEqual(
        clog.map(({ username, obtained }) => [username, obtained]),
        [
          ["Collector", 3],
          ["Farmer", 1],
          ["Pet only", 1],
        ],
      );
      assert.deepStrictEqual(
        purples.map(({ username, quantity }) => [username, quantity]),
        [
          ["Farmer", 7],
          ["Collector", 2],
        ],
      );
      // Each with its own items, in the order of the event.
      assert.deepStrictEqual(clog[0]?.items, [
        { id: PET, quantity: 1 },
        { id: BOW, quantity: 1 },
        { id: STAFF, quantity: 1 },
      ]);
      assert.deepStrictEqual(purples[1]?.items, [
        { id: BOW, quantity: 1 },
        { id: STAFF, quantity: 1 },
      ]);
      assert.notInclude(JSON.stringify(clog), accountIdOf("Collector"));
    }).pipe(onOwnDatabase),
  );

  it.effect("put who was there first above the others", () =>
    Effect.gen(function* () {
      yield* insertOwner("Late", { [BOW]: 1 }, "2026-11-02 00:00:00");
      yield* insertOwner("Zeroth", { [BOW]: 1 }, "2026-11-01 00:00:00");
      const { clog, purples } = yield* countAndRead;
      for (const leaderboard of [clog, purples]) {
        assert.deepStrictEqual(
          leaderboard.map(({ username }) => username),
          ["Zeroth", "Late"],
        );
      }
    }).pipe(onOwnDatabase),
  );

  it.effect("aren't there before the first count", () =>
    Effect.gen(function* () {
      const eventLeaderboards = yield* EventLeaderboards;
      const { answer } = yield* asRequest(eventLeaderboards.get);
      assert.deepStrictEqual(answer, { isLive: true, counted: Option.none() });
    }).pipe(onOwnDatabase),
  );

  it.effect.each([null, { ...EVENT, purpleItemIds: [] }])(
    "need an event that started",
    (event) =>
      Effect.gen(function* () {
        const eventLeaderboards = yield* EventLeaderboards;
        yield* eventLeaderboards.recount;
        const { answer } = yield* asRequest(eventLeaderboards.get);
        assert.deepStrictEqual(answer, {
          isLive: false,
          counted: Option.none(),
        });
      }).pipe(Effect.provide(testLayer(event))),
  );

  it.effect.skipIf(FRONTPAGE_EVENT === null)(
    "use the index that is written down with the event",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const source = yield* fs.readFileString(
          path.join(
            import.meta.dirname,
            "../../../../packages/runescape/src/frontpage-event.ts",
          ),
        );
        const [index = ""] = /create index concurrently .*;/.exec(source) ?? [];
        const [, name = "none"] = /concurrently (\S+)/.exec(index) ?? [];
        const sql = yield* SqlClient.SqlClient;
        yield* sql.unsafe(index).unprepared;
        const queries = yield* MetricsSql.make;

        const plan = yield* sql.withTransaction(
          Effect.gen(function* () {
            // Too few players here for Postgres to prefer an index.
            yield* sql`set local enable_seqscan = off`;
            yield* sql`set local enable_bitmapscan = on`;
            const { clogItemIds = [], purpleItemIds = [] } =
              FRONTPAGE_EVENT ?? {};
            yield* queries.findBest({ clogItemIds, purpleItemIds });
            return yield* sql<{ readonly scans: number }>`
              select pg_stat_get_xact_numscans(${name}::regclass)::int as scans
            `;
          }),
        );
        assert.isAbove(plan[0]?.scans ?? 0, 0);
      }).pipe(Effect.provide([testLayer(FRONTPAGE_EVENT), NodeServices.layer])),
  );
});

it.effect("the numbers of accounts and activities are estimates", () =>
  Effect.gen(function* () {
    yield* insertMember("Alice");
    const queries = yield* MetricsSql.make;
    assert.strictEqual(
      (yield* queries.estimateCounts(undefined)).totalAccounts,
      0,
    );
    const sql = yield* SqlClient.SqlClient;
    yield* sql`analyze accounts`;
    assert.deepStrictEqual(yield* queries.estimateCounts(undefined), {
      totalAccounts: 1,
      totalActivities: 0,
    });
  }).pipe(onOwnDatabase),
);
