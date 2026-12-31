import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Option, Schema } from "effect";
import { TestClock } from "effect/testing";
import { inspect } from "node:util";

import { Kv, KvError, orMiss } from "./kv.ts";

it.effect("an error doesn't say whose key it was", () =>
  Effect.gen(function* () {
    const kv = yield* Kv;
    const error = yield* Effect.flip(kv.put("diff:an-id", Schema.String, ""));
    assert.notInclude(inspect(error), "an-id");
  }).pipe(
    Effect.provide(
      Kv.layer({
        put: () => Promise.reject(new Error("KV PUT failed")),
      } as unknown as KVNamespace),
    ),
  ),
);

it.effect("a KV that never answers takes nothing", () =>
  Effect.gen(function* () {
    const kv = yield* Kv;
    for (const write of [kv.putText("key", "text"), kv.remove("key")]) {
      const writing = yield* Effect.forkChild(Effect.flip(write));
      yield* TestClock.adjust("10 seconds");
      assert.instanceOf(yield* Fiber.join(writing), KvError);
    }
  }).pipe(
    Effect.provide(
      Kv.layer({
        put: () => Effect.runPromise(Effect.never),
        delete: () => Effect.runPromise(Effect.never),
      } as unknown as KVNamespace),
    ),
  ),
);

it.effect("a KV that never answers is an empty one", () =>
  Effect.gen(function* () {
    const kv = yield* Kv;
    const reading = yield* Effect.forkChild(
      orMiss(kv.get("key", Schema.String)),
    );
    yield* TestClock.adjust("2 seconds");
    assert.isTrue(Option.isNone(yield* Fiber.join(reading)));
  }).pipe(
    Effect.provide(
      Kv.layer({
        get: () => Effect.runPromise(Effect.never),
      } as unknown as KVNamespace),
    ),
  ),
);
