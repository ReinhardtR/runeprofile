import { assert, it } from "@effect/vitest";
import { Effect, Fiber } from "effect";
import { TestClock } from "effect/testing";

import { Bucket } from "./bucket.ts";

it.effect("nobody waits long for a file that never comes", () =>
  Effect.gen(function* () {
    const bucket = yield* Bucket;
    const moving = yield* Effect.forkChild(
      Effect.flip(bucket.move("example", "another")),
    );
    yield* TestClock.adjust("5 seconds");
    assert.strictEqual((yield* Fiber.join(moving))._tag, "BucketError");
  }).pipe(
    Effect.provide(
      Bucket.layer({
        get: () => Effect.runPromise(Effect.never),
      } as unknown as R2Bucket),
    ),
  ),
);
