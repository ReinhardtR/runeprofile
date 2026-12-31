import { assert, it } from "@effect/vitest";
import { Effect, Exit, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { BossRecords } from "../boss-records/boss-records.ts";
import { RaceLayer, makeSlow, sleep, syncOf } from "../testing/races.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";

// Two players who swap names wait for each other. Postgres ends whoever finds
// that out first: here a report that only waited for one of them. Syncs try
// again, reports of records, bans and deletes don't.
it.effect("saves records while two players swap names", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const records = yield* BossRecords;
    const one = accountIdOf("one");
    const two = accountIdOf("two");
    yield* syncOf({ id: one, username: "Foo" });
    yield* syncOf({ id: two, username: "Bar" });
    // They asked for it at the same moment before, so now both wait.
    yield* sql`
      update accounts set pending_username
        = case username when 'Foo' then 'Bar' else 'Foo' end
    `;
    // So that both first save their last day, slowly.
    yield* sql`update accounts set totals_day = totals_day - 1`;
    yield* makeSlow("player_history");

    const swap = yield* Effect.forkChild(
      Effect.all(
        [
          syncOf({ id: one, username: "Bar" }),
          syncOf({ id: two, username: "Foo" }),
        ],
        { concurrency: "unbounded" },
      ),
    );
    yield* sleep(200);
    const report = yield* Effect.exit(
      asRequest(
        records.report(one, { killCounts: { zulrah: 6 }, personalBests: {} }),
      ),
    );
    yield* Fiber.join(swap);

    assert.isTrue(Exit.isSuccess(report), String(report));
    const [saved] = yield* sql<{ readonly kills: number }>`
      select (highest_kill_counts->>'Zulrah')::int as kills
      from boss_records where account_id = ${one}
    `;
    assert.strictEqual(saved?.kills, 6);
  }).pipe(Effect.provide(RaceLayer)),
);
