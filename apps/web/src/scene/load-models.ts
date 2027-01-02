import { Cause, Effect, Option } from "effect";

import { Models } from "../api/models.ts";
import { loadCode } from "../browser/load-code.ts";

const parse = Effect.fnUntraced(function* (bytes: ArrayBuffer) {
  const { loadModel } = yield* loadCode(
    () => import("@runeprofile/model-renderer"),
  );
  // A copy, since sorting a shown model rewrites its bytes in place.
  return (yield* Effect.tryPromise(() => loadModel(bytes.slice(0)))).object;
});

/** Everyone looks like something: without a model of their own, the default. */
export const loadPlayer = Effect.fn("loadPlayer")(function* (username: string) {
  const models = yield* Models;
  const fallback = Effect.flatMap(models.fallback, parse);
  return yield* models.player(username).pipe(
    Effect.flatMap(Option.match({ onNone: () => fallback, onSome: parse })),
    Effect.tapError((error) =>
      Effect.logWarning("Showing the default player model", Cause.fail(error)),
    ),
    Effect.catch(() => fallback),
  );
});

/** None for a player without a pet out, or with one that can't be shown. */
export const loadPet = Effect.fn("loadPet")(
  function* (username: string) {
    const bytes = yield* (yield* Models).pet(username);
    return Option.isNone(bytes)
      ? Option.none()
      : Option.some(yield* parse(bytes.value));
  },
  Effect.tapError((error) =>
    Effect.logWarning("Showing no pet", Cause.fail(error)),
  ),
  Effect.orElseSucceed(() => Option.none()),
);
