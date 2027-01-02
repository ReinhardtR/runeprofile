import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { savedPlayer } from "../testing/hiscore-checks.ts";
import { TestLayer, World, sync } from "../testing/world.ts";

it.effect(
  "isn't news when the game was still loading in their first sync",
  () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* sync({ skills: { Attack: 0, Mining: 0 }, killCounts: {} });
      // Years of playing, that we hear of for the first time.
      yield* sync({
        skills: { Attack: 13_040_000, Mining: 20_000_000 },
        quests: { 1: 2 },
      });
      assert.deepStrictEqual((yield* savedPlayer("Me")).events, []);
      assert.deepStrictEqual(world.posted, []);
    }).pipe(Effect.provide(TestLayer)),
);
