import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { Bans } from "../bans/bans.ts";
import { RaceLayer, makeSlow, sleep, syncOf } from "../testing/races.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";

// The old code too. There is no row to wait for yet, so the ban finds no
// profile, and the sync no ban.
it.effect("removes a profile that is made during the ban", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const bans = yield* Bans;
    const accountId = accountIdOf("example");
    yield* makeSlow("player_skills");

    const firstSync = yield* Effect.forkChild(
      Effect.exit(syncOf({ id: accountId, username: "Example" })),
    );
    yield* sleep(300);
    yield* asRequest(
      bans.ban({
        accountId,
        reason: "private_server",
        removesProfile: true,
        username: "Example",
      }),
    );
    yield* Fiber.join(firstSync);

    assert.lengthOf(yield* sql`select from bans`, 1);
    assert.deepStrictEqual(yield* sql`select username from accounts`, []);
  }).pipe(Effect.provide(RaceLayer)),
);
