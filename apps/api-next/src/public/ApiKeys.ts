import { Context, Effect, Layer, Option, Schema } from "effect";
import { Digest } from "effect/crypto";

import { Kv } from "../platform/Kv.ts";
import * as ApiKeysSql from "./ApiKeysSql.ts";

export const ApiKey = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tier: Schema.String,
});
export interface ApiKey extends Schema.Schema.Type<typeof ApiKey> {}

/** We only save the hash of a key. */
export class ApiKeys extends Context.Service<
  ApiKeys,
  {
    readonly find: (key: string) => Effect.Effect<Option.Option<ApiKey>>;
  }
>()("runeprofile/public/ApiKeys") {
  static readonly layer = Layer.effect(
    ApiKeys,
    Effect.gen(function* () {
      const kv = yield* Kv;
      const digest = yield* Digest.Digest;
      const { findActive } = yield* ApiKeysSql.make;

      const find = Effect.fn("ApiKeys.find")(function* (key: string) {
        const hash = yield* digest.digestHex(
          Digest.sha256,
          new TextEncoder().encode(key),
        );
        const cacheKey = `api_key:${hash}`;
        const cached = yield* kv.get(cacheKey, ApiKey);
        if (Option.isSome(cached)) return cached;

        const found = yield* findActive(hash);
        if (Option.isSome(found)) {
          yield* kv.put(cacheKey, ApiKey, found.value, {
            expiresIn: "5 minutes",
          });
        }
        return found;
      });

      return ApiKeys.of({ find: (key) => Effect.orDie(find(key)) });
    }),
  );
}
