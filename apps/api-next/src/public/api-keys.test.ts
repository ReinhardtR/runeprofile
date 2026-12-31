import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { Digest } from "effect/crypto";
import { TestConsole } from "effect/testing";

import { Postgres, insert } from "@runeprofile/database/testing";

import { Kv } from "../platform/kv.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { ApiKeys } from "./api-keys.ts";

const ADDRESS = "192.0.2.1";

/** Knows "a-key", and has room for one key that isn't in KV. */
const withApiKeys = <A, E>(
  test: Effect.Effect<A, E, ApiKeys>,
  { namespace } = memoryKv(),
) => {
  let room = 1;
  const limiter = RateLimiters.of({
    allows: () => Effect.sync(() => room-- > 0),
  });
  return Effect.gen(function* () {
    const digest = yield* Digest.Digest;
    const keyHash = yield* digest.digestHex(
      Digest.sha256,
      new TextEncoder().encode("a-key"),
    );
    yield* insert("api_keys", { id: "one", keyHash, name: "Test" });
    return yield* test;
  }).pipe(
    Effect.provide(
      ApiKeys.layer.pipe(
        Layer.provide([
          Kv.layer(namespace),
          Layer.succeed(RateLimiters, limiter),
        ]),
        Layer.provideMerge([Postgres.layer, Digest.layerWebCrypto]),
      ),
    ),
  );
};

const findKey = (key: string) =>
  Effect.gen(function* () {
    const keys = yield* ApiKeys;
    const { answer } = yield* asRequest(keys.find(key, ADDRESS));
    return answer;
  });

describe("a key", () => {
  it.effect.each([{ isFull: true }, { isDown: true }])(
    "is known without KV: %o",
    (problem) =>
      withApiKeys(
        Effect.gen(function* () {
          assert.isTrue(Option.isSome(yield* findKey("a-key")));
          assert.isNotEmpty(yield* TestConsole.errorLines);
        }),
        memoryKv(problem),
      ),
  );

  it.effect("only counts as unknown until it is in KV", () =>
    withApiKeys(
      Effect.gen(function* () {
        yield* findKey("a-key");
        assert.isTrue(Option.isSome(yield* findKey("a-key")));
      }),
    ),
  );

  it.effect("can't be guessed without end", () =>
    withApiKeys(
      Effect.gen(function* () {
        assert.isTrue(Option.isNone(yield* findKey("guess-1")));
        const error = yield* Effect.flip(findKey("guess-2"));
        assert.strictEqual(error._tag, "RATE_LIMIT_EXCEEDED");
      }),
    ),
  );
});
