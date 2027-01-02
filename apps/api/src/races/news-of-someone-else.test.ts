import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  checkNow,
  insertIdle,
  ranked,
  savedPlayer,
} from "../testing/hiscore-checks.ts";
import { ME, TestLayer, World, sync } from "../testing/world.ts";

it.effect("isn't told twice when they reached it too", () =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* insertIdle("Me", 3, { Attack: 13_000_000, Mining: 2_000 });
    // Someone else took the name.
    world.hiscores = ranked({ Attack: 13_034_500, Mining: 3_000 });
    yield* checkNow("Me");
    yield* sync({
      id: ME,
      username: "Another",
      skills: { Attack: 13_040_000, Mining: 2_000 },
    });
    const level = { type: "level_up", data: { name: "Attack", level: 99 } };
    assert.deepStrictEqual((yield* savedPlayer("Me")).events, [level]);
    assert.deepStrictEqual(
      world.posted.flatMap(({ activities }) => activities),
      [level] as never,
    );
  }).pipe(Effect.provide(TestLayer)),
);
