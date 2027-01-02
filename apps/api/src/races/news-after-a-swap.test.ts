import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import {
  checkNow,
  insertIdle,
  letDaysPass,
  ranked,
} from "../testing/hiscore-checks.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";

it.effect("is news after two players swapped names", () =>
  Effect.gen(function* () {
    const world = yield* World;
    const skills = { Attack: 13_000_000 };
    yield* insertIdle("One", 20, skills);
    yield* insertIdle("Two", 20, skills);
    yield* sync({ id: accountIdOf("Two"), username: "One", skills });
    yield* sync({ id: accountIdOf("One"), username: "Two", skills });
    assert.lengthOf(world.posted, 0);
    yield* letDaysPass(2);
    world.hiscoresOf.set("Two", ranked({ Attack: 13_034_431 }));
    world.hiscoresOf.set("One", ranked({ Attack: 13_034_431 }));
    assert.deepInclude(yield* checkNow("One", "Two"), { gained: 2 });
    assert.deepStrictEqual(
      world.posted.map(({ username }) => username).toSorted(),
      ["One", "Two"],
    );
  }).pipe(Effect.provide(TestLayer)),
);
