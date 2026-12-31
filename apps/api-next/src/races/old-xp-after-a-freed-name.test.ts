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

it.effect("isn't news because they got the name they waited for", () =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* insertIdle("Holder", 1, { Attack: 1_000_000 });
    // From before we kept the day of their XP.
    yield* insertIdle(
      "Waiting",
      60,
      { Attack: 13_000_000 },
      { pendingUsername: "Holder", totalsDay: null },
    );
    yield* sync({ id: accountIdOf("Holder"), username: "Another" });

    yield* letDaysPass(2);
    world.hiscoresOf.set("Holder", ranked({ Attack: 13_034_431 }));
    assert.deepInclude(yield* checkNow("Waiting"), { gained: 1 });
    // They reached 99 somewhere in the last two months.
    assert.deepStrictEqual(
      world.posted.flatMap(({ activities }) => activities),
      [],
    );
  }).pipe(Effect.provide(TestLayer)),
);
