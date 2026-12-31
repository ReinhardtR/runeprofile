import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { RaceLayer, outside, syncOf } from "../testing/races.ts";
import { accountIdOf } from "../testing/rows.ts";

// The old code too. The activity is saved, so no later sync posts it.
it.effect("posts what it saved when the model files hang", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const id = accountIdOf("example");
    yield* syncOf({ id, username: "Old", skills: { Attack: 13_000_000 } });
    outside.files.set("old", "model");
    outside.onFile = () => Effect.never;

    // The plugin gives up, and the worker stops.
    yield* syncOf({
      id,
      username: "Example",
      skills: { Attack: 13_034_431 },
    }).pipe(Effect.timeoutOption("3 seconds"), TestClock.withLive);

    assert.lengthOf(yield* sql`select from activities`, 1);
    assert.lengthOf(outside.posted, 1);
  }).pipe(Effect.provide(RaceLayer)),
);
