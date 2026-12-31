import { assert, it } from "@effect/vitest";
import { Effect } from "effect";

import { RaceLayer, outside, sleep, syncOf } from "../testing/races.ts";
import { accountIdOf } from "../testing/rows.ts";

const one = accountIdOf("one");
const two = accountIdOf("two");
const modelOf = (username: string) => outside.files.get(username.toLowerCase());

// No race: every swap does this. The old code too.
it.effect("gives both players their own model after a swap", () =>
  Effect.gen(function* () {
    yield* syncOf({ id: one, username: "Foo" });
    yield* syncOf({ id: two, username: "Bar" });
    outside.files.set("foo", "model of one").set("bar", "model of two");

    yield* syncOf({ id: one, username: "Bar" });
    yield* syncOf({ id: two, username: "Foo" });

    assert.strictEqual(modelOf("Bar"), "model of one");
    assert.strictEqual(modelOf("Foo"), "model of two");
  }).pipe(Effect.provide(RaceLayer)),
);

// The old code too.
it.effect("keeps the models apart when a name is taken right away", () =>
  Effect.gen(function* () {
    yield* syncOf({ id: one, username: "Foo" });
    yield* syncOf({ id: two, username: "Bar" });
    outside.files.set("foo", "model of one").set("bar", "model of two");
    let isFirst = true;
    outside.onFile = (action, key) => {
      if (action !== "get" || key !== "foo" || !isFirst) return Effect.void;
      isFirst = false;
      return Effect.sleep("500 millis");
    };

    const takesFoo = Effect.andThen(
      sleep(200),
      syncOf({ id: two, username: "Foo" }),
    );
    yield* Effect.all([syncOf({ id: one, username: "New" }), takesFoo], {
      concurrency: "unbounded",
    });

    assert.strictEqual(modelOf("New"), "model of one");
    assert.strictEqual(modelOf("Foo"), "model of two");
  }).pipe(Effect.provide(RaceLayer)),
);
