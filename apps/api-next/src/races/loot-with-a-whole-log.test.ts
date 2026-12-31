import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";

import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep, sync } from "../testing/world.ts";

// The goal of the loot is decided before the lock, from the 50 that were saved
// then.
it.effect("adds loot to the log that was saved while it waited", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [item = 0, ...others] = COLLECTION_LOG_ITEM_IDS.slice(0, 25);
    const log = Object.fromEntries([item, ...others].map((id) => [id, 3]));
    const player = { id: accountIdOf("example"), username: "Example" };
    yield* sync({ ...player, items: { ...log, [item]: 50 } });
    yield* sql`update accounts set force_resync_items = true`;
    yield* makeSlow("player_items");

    const whole = yield* Effect.forkChild(sync({ ...player, items: log }));
    yield* sleep(200);
    yield* sync({ ...player, itemDeltas: { [item]: 1 } });
    yield* Fiber.join(whole);

    const [saved] = yield* sql<{ readonly quantity: number }>`
      select quantities[array_position(ids, ${item})] as quantity
      from player_items
    `;
    assert.include([3, 4], saved?.quantity);
  }).pipe(Effect.provide(TestLayer)),
);
