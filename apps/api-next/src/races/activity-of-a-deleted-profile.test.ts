import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { Activities } from "../activities/activities.ts";
import { Players } from "../players/players.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, makeSlow, sleep, sync } from "../testing/world.ts";

// No foreign key goes from an activity to its player.
it.effect("leaves no activity of a profile that is deleted meanwhile", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const activities = yield* Activities;
    const players = yield* Players;
    const accountId = accountIdOf("example");
    yield* sync({ id: accountId, username: "Example" });
    yield* makeSlow("activities");

    const drop = yield* Effect.forkChild(
      Effect.exit(
        asRequest(
          activities.report(accountId, [
            { type: "valuable_drop", data: { itemId: 20997, value: 5 } },
          ]),
        ),
      ),
    );
    yield* sleep(200);
    yield* asRequest(players.remove(accountId));
    yield* Fiber.join(drop);

    assert.lengthOf(yield* sql`select from accounts`, 0);
    assert.lengthOf(yield* sql`select from activities`, 0);
  }).pipe(Effect.provide(TestLayer)),
);
