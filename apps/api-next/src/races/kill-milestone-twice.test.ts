import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import {
  checkNow,
  insertIdle,
  letDaysPass,
  ranked,
  savedPlayer,
} from "../testing/hiscore-checks.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";

const SKILLS = { Attack: 1_000, Mining: 2_000 };
const MILESTONE = {
  type: "kc_milestone",
  data: { boss: "Zulrah", kc: 1_000 },
} as const;

const syncWith = (zulrah: number, username = "Example") =>
  sync({
    id: accountIdOf("Example"),
    username,
    skills: SKILLS,
    killCounts: { zulrah },
  });

/** Their plugin knows of 990, and they go on with their phone. */
const passOnMobile = Effect.gen(function* () {
  const world = yield* World;
  yield* insertIdle("Example", 1, SKILLS);
  yield* syncWith(990);
  yield* letDaysPass(2);
  world.hiscoresOf.set("Example", ranked(SKILLS, { Zulrah: 1_010 }));
  yield* checkNow("Example");
});

const toldOnce = Effect.gen(function* () {
  const world = yield* World;
  assert.deepStrictEqual((yield* savedPlayer("Example")).events, [MILESTONE]);
  assert.deepStrictEqual(
    world.posted
      .flatMap(({ activities }) => activities)
      .filter(({ type }) => type === MILESTONE.type),
    [MILESTONE],
  );
});

describe("a kill milestone that the hiscores told", () => {
  it.effect("isn't told again after a resync", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* passOnMobile;
      yield* sql`update accounts set force_resync = true`;
      yield* syncWith(990);
      yield* letDaysPass(2);
      yield* checkNow("Example");
      yield* toldOnce;
    }).pipe(Effect.provide(TestLayer)),
  );

  // What the hiscores said since the last sync goes then, as nobody can tell
  // which of it was theirs. Nothing remembers what Discord heard of it.
  it.effect.fails(
    "isn't told again after someone else had their old name",
    () =>
      Effect.gen(function* () {
        const world = yield* World;
        yield* passOnMobile;
        yield* letDaysPass(2);
        world.hiscoresOf.set(
          "Example",
          ranked({ Attack: 5_000, Mining: 5_000 }, { Zulrah: 1_010 }),
        );
        yield* checkNow("Example");
        yield* syncWith(991, "Renamed");
        yield* syncWith(1_011, "Renamed");
        yield* toldOnce;
      }).pipe(Effect.provide(TestLayer)),
  );
});
