import { Context, Effect, Layer, Option, Struct } from "effect";
import { Digest } from "effect/crypto";

import { type NotDone, notDone } from "../api/not-done.ts";
import { Env } from "../platform/env.ts";
import type { ApiKey, NewApiKey, Tier } from "./api-keys-api.ts";
import * as ApiKeysSql from "./api-keys-sql.ts";

/** For the public API. We only save the hash of a key. */
export class ApiKeys extends Context.Service<
  ApiKeys,
  {
    readonly list: Effect.Effect<ReadonlyArray<ApiKey>>;
    readonly create: (
      key: NewApiKey,
    ) => Effect.Effect<{ readonly key: string }, NotDone>;
    readonly setActive: (change: {
      readonly id: string;
      readonly isActive: boolean;
    }) => Effect.Effect<void, NotDone>;
    readonly setTier: (change: {
      readonly id: string;
      readonly tier: Tier;
    }) => Effect.Effect<void, NotDone>;
    readonly remove: (id: string) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/ApiKeys") {
  static readonly layer = Layer.effect(
    ApiKeys,
    Effect.gen(function* () {
      const { KV } = yield* Env;
      const digest = yield* Digest.Digest;
      const queries = yield* ApiKeysSql.make;

      /** The API remembers a key for five minutes, so a change waits for that. */
      const forget = Effect.fnUntraced(function* (
        changed: Option.Option<{ readonly keyHash: string }>,
      ) {
        if (Option.isNone(changed)) {
          return yield* notDone("This key isn't there anymore.");
        }
        yield* Effect.tryPromise(() =>
          KV.delete(`api_key:${changed.value.keyHash}`),
        ).pipe(
          Effect.ignore({ log: "Error", message: "API key not forgotten" }),
        );
      });

      return ApiKeys.of({
        list: queries.list().pipe(Effect.withSpan("ApiKeys.list")),

        create: Effect.fn("ApiKeys.create")(function* (newKey) {
          const secret = yield* Effect.sync(() => crypto.randomUUID());
          const key = `rp_${secret.replaceAll("-", "")}`;
          const keyHash = yield* digest
            .digestHex(Digest.sha256, new TextEncoder().encode(key))
            .pipe(Effect.orDie);
          const created = yield* queries.create(
            Struct.assign(newKey, { keyHash }),
          );
          if (Option.isNone(created)) {
            return yield* notDone(
              "This key was made already. If you didn't see it, delete it and make another one.",
            );
          }
          return { key };
        }),

        setActive: Effect.fn("ApiKeys.setActive")((change) =>
          Effect.flatMap(queries.setActive(change), forget),
        ),
        setTier: Effect.fn("ApiKeys.setTier")((change) =>
          Effect.flatMap(queries.setTier(change), forget),
        ),
        remove: Effect.fn("ApiKeys.remove")((id) =>
          Effect.flatMap(queries.remove(id), forget),
        ),
      });
    }),
  );
}
