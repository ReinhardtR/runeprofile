import { Context, Effect, Layer, Option } from "effect";
import { Digest } from "effect/crypto";

import { Background } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import * as ApiKeysSql from "./api-keys-sql.ts";
import { ApiKey } from "./api-keys-sql.ts";
import { RateLimitExceeded } from "./errors.ts";

/** We only save the hash of a key. */
export class ApiKeys extends Context.Service<
  ApiKeys,
  {
    /** Fails for an address that sends too many keys we don't know. */
    readonly find: (
      key: string,
      address: string,
    ) => Effect.Effect<Option.Option<ApiKey>, RateLimitExceeded>;
  }
>()("runeprofile/public/ApiKeys") {
  static readonly layer = Layer.effect(
    ApiKeys,
    Effect.gen(function* () {
      const kv = yield* Kv;
      const digest = yield* Digest.Digest;
      const limiters = yield* RateLimiters;
      const queries = yield* ApiKeysSql.make;

      const find = Effect.fn("ApiKeys.find")(function* (
        key: string,
        address: string,
      ) {
        const hash = yield* digest
          .digestHex(Digest.sha256, new TextEncoder().encode(key))
          .pipe(Effect.orDie);
        const cacheKey = `api_key:${hash}`;
        const cached = yield* orMiss(kv.get(cacheKey, ApiKey));
        if (Option.isSome(cached)) return cached;

        // The highest limit we have, so a real key alone never reaches it.
        if (!(yield* limiters.allows("publicPartner", address))) {
          return yield* new RateLimitExceeded({ error: "Too many requests" });
        }
        const found = yield* queries.findActive(hash);
        if (Option.isSome(found)) {
          const background = yield* Background;
          yield* background.run(
            "Caching an API key",
            kv.put(cacheKey, ApiKey, found.value, { expiresIn: "5 minutes" }),
          );
        }
        return found;
      });

      return ApiKeys.of({ find });
    }),
  );
}
