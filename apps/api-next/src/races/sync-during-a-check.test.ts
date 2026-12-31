import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";

import {
  checkNow,
  checkRowOf,
  ranked,
  runMinute,
  savedPlayer,
} from "../testing/hiscore-checks.ts";
import {
  TestLayer,
  World,
  makeSlow,
  sleep,
  sync,
  whenAsked,
} from "../testing/world.ts";

const AT_99 = { Attack: 13_034_431 };

/** The next sync has what they had in KV, and doesn't look at our database. */
const start = Effect.gen(function* () {
  const world = yield* World;
  yield* sync({ skills: { Attack: 13_000_000 } });
  yield* TestClock.adjust("3 days");
  world.hiscores = ranked(AT_99);
  return world;
});

describe("a sync during a check", () => {
  it.effect("comes first when it was saved before the answer", () =>
    Effect.gen(function* () {
      const world = yield* start;
      yield* whenAsked(
        sync({ username: "New name", skills: { Attack: 13_000_100 } }),
      );
      assert.deepInclude(yield* checkNow("Me"), { synced: 1 });
      assert.deepInclude(yield* savedPlayer("Me"), {
        attack: 13_000_100,
        events: [],
      });
      assert.deepInclude(yield* checkRowOf("New name"), {
        daysUntilNext: 10,
        raisedFrom: null,
      });
      assert.lengthOf(world.posted, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives no level twice when it waits for the check", () =>
    Effect.gen(function* () {
      const world = yield* start;
      yield* makeSlow("player_history");
      yield* Effect.all(
        [
          checkNow("Me"),
          Effect.andThen(sleep(250), sync({ skills: { Attack: 13_034_500 } })),
        ],
        { concurrency: "unbounded" },
      );
      const { attack, events } = yield* savedPlayer("Me");
      assert.strictEqual(attack, 13_034_500);
      assert.lengthOf(events, 1);
      assert.lengthOf(world.posted, 1);
      assert.deepInclude(yield* checkRowOf("Me"), {
        raisedFrom: null,
        activityIds: [],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives no level twice when an earlier check had less", () =>
    Effect.gen(function* () {
      const world = yield* start;
      world.hiscores = ranked({ Attack: 13_010_000 });
      yield* checkNow("Me");
      yield* TestClock.adjust("1 day");
      world.hiscores = ranked(AT_99);
      yield* makeSlow("player_history");
      yield* Effect.all(
        [
          checkNow("Me"),
          Effect.andThen(sleep(250), sync({ skills: { Attack: 13_034_500 } })),
        ],
        { concurrency: "unbounded" },
      );
      assert.lengthOf((yield* savedPlayer("Me")).events, 1);
      assert.lengthOf(world.posted, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves nothing of someone else when it waits for it", () =>
    Effect.gen(function* () {
      const world = yield* start;
      world.hiscores = ranked({ Attack: 15_000_000 }, { Zulrah: 500 });
      yield* makeSlow("player_history");
      yield* Effect.all(
        [
          checkNow("Me"),
          Effect.andThen(sleep(250), sync({ skills: { Attack: 13_000_100 } })),
        ],
        { concurrency: "unbounded" },
      );
      assert.lengthOf(world.lookedUp, 1);
      assert.deepInclude(yield* savedPlayer("Me"), {
        attack: 13_000_100,
        kills: { Zulrah: 5 },
        events: [],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is what counts when it is halfway at that moment", () =>
    Effect.gen(function* () {
      const world = yield* start;
      yield* makeSlow("player_history");
      yield* whenAsked(sleep(100));
      yield* Effect.all(
        [sync({ skills: AT_99 }), Effect.andThen(sleep(100), checkNow("Me"))],
        { concurrency: "unbounded" },
      );
      assert.lengthOf((yield* savedPlayer("Me")).events, 1);
      assert.lengthOf(world.posted, 1);
      assert.strictEqual((yield* checkRowOf("Me"))?.raisedFrom, null);
      yield* runMinute;
    }).pipe(Effect.provide(TestLayer)),
  );
});
