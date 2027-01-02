import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";

// The tasks are bits that only ever get set, but the bits of
// an older report replace those of a newer one.
it.effect("posts a combat task once when an older report comes last", () =>
  Effect.gen(function* () {
    const world = yield* World;
    const player = { id: accountIdOf("example"), username: "Example" };
    const older = { ...player, combatAchievementVarps: { 3116: 0b01 } };
    const newer = { ...player, combatAchievementVarps: { 3116: 0b11 } };
    yield* sync(older);
    yield* sync(newer);
    yield* sync(older);
    yield* sync(newer);

    const posted = world.posted.flatMap(({ activities }) => activities);
    assert.lengthOf(posted, 1);
  }).pipe(Effect.provide(TestLayer)),
);
