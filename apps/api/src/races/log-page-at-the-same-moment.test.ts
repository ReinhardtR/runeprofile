import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Players } from "../players/players.ts";
import {
  checkNow,
  insertIdle,
  letDaysPass,
  ranked,
  savedPlayer,
} from "../testing/hiscore-checks.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, makeSlow, sleep, sync } from "../testing/world.ts";

const EXAMPLE = accountIdOf("Example");
const ALMOST_99 = { Attack: 13_000_000, Mining: 2_000 };

const choosePage = Effect.andThen(
  sleep(150),
  Players.use((players) => players.setDefaultClogPage(EXAMPLE, "Zulrah")),
);

describe("a page of their log that they choose", () => {
  it.effect("during a sync, leaves when we heard their XP", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 30, ALMOST_99);
      yield* makeSlow("activities");
      yield* Effect.all(
        [
          sync({
            id: EXAMPLE,
            username: "Example",
            skills: ALMOST_99,
            quests: { 1: 2 },
          }),
          choosePage,
        ],
        { concurrency: "unbounded" },
      );

      yield* letDaysPass(3);
      world.posted.length = 0;
      world.hiscores = ranked({ ...ALMOST_99, Attack: 13_034_431 });
      yield* checkNow("Example");
      assert.strictEqual((yield* savedPlayer("Example")).attack, 13_034_431);
      assert.deepStrictEqual(
        world.posted.flatMap(({ activities }) => activities),
        [{ type: "level_up", data: { name: "Attack", level: 99 } }],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("while they delete their profile, finds no profile", () =>
    Effect.gen(function* () {
      const players = yield* Players;
      const sql = yield* SqlClient.SqlClient;
      yield* insertIdle("Example", 3);
      yield* makeSlow("activities");
      yield* sql`
        create trigger slow_too before delete on activities
        for each statement execute function slow()
      `;
      const [, error] = yield* Effect.all(
        [asRequest(players.remove(EXAMPLE)), Effect.flip(choosePage)],
        { concurrency: "unbounded" },
      );
      assert.strictEqual(error._tag, "AccountNotFound");
    }).pipe(Effect.provide(TestLayer)),
  );
});
