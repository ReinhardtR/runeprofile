import { Context, Effect } from "effect";

import * as Background from "../platform/Background.ts";
import { RequestLog } from "../platform/RequestLog.ts";

/**
 * Runs it like a request, waits for the work after it, and gives what it
 * logged too.
 */
export const asRequest = <A, E, R>(handle: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const logged: Record<string, unknown> = {};
    const background = yield* Background.make;
    const answer = yield* handle.pipe(
      Effect.provide(
        Context.make(Background.Background, background).pipe(
          Context.add(RequestLog, {
            add: (fields) => Effect.sync(() => Object.assign(logged, fields)),
            write: () => Effect.void,
          }),
        ),
      ),
    );
    yield* background.done;
    return { answer, logged };
  }).pipe(Effect.scoped);

/** KV, with what is in it. */
export const memoryKv = ({ isFull = false } = {}) => {
  const saved = new Map<string, string>();
  const namespace = {
    get: async (key: string) => saved.get(key) ?? null,
    put: async (key: string, value: string) => {
      if (isFull) throw new Error("limit reached");
      saved.set(key, value);
    },
  };
  return { saved, namespace: namespace as unknown as KVNamespace };
};
