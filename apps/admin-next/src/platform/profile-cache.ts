import { Context, Effect, Layer } from "effect";

import type { AccountId } from "@runeprofile/domain/account";

import { Env } from "./env.ts";

/** What the API remembers of a profile between syncs. */
export class ProfileCache extends Context.Service<
  ProfileCache,
  { readonly forget: (id: AccountId) => Effect.Effect<void> }
>()("runeprofile/admin/ProfileCache") {
  static readonly layer = Layer.effect(
    ProfileCache,
    Effect.gen(function* () {
      const { KV } = yield* Env;
      return ProfileCache.of({
        forget: (id) =>
          Effect.tryPromise(() => KV.delete(`diff:${id}`)).pipe(
            Effect.ignore({ log: "Error", message: "Progress not forgotten" }),
          ),
      });
    }),
  );
}
