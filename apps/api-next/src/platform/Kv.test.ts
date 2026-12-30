import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Option, Schema } from "effect";
import { TestClock } from "effect/testing";

import { Kv, orMiss } from "./Kv.ts";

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
