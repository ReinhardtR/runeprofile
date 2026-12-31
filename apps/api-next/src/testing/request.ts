import { Context, Effect } from "effect";

import * as Background from "../platform/background.ts";
import * as Logs from "../platform/logs.ts";
import { RequestLog } from "../platform/request-log.ts";

/**
 * Runs it like a request, waits for the work after it, and gives what it
 * logged too.
 */
export const asRequest = <A, E, R>(handle: Effect.Effect<A, E, R>) =>
  Effect.gen(function* () {
    const logged: Record<string, unknown> = {};
    const context = Logs.make({})
      .forRequest(new Request("https://test"))
      .pipe(
        Context.add(RequestLog, {
          add: (fields) => Effect.sync(() => Object.assign(logged, fields)),
          write: () => Effect.void,
        }),
      );
    const background = yield* Effect.provide(Background.make, context);
    const answer = yield* handle.pipe(
      Effect.provide(Context.add(context, Background.Background, background)),
      Effect.ensuring(background.done),
    );
    return { answer, logged };
  }).pipe(Effect.scoped);

/** KV, with what is in it. */
export const memoryKv = ({ isFull = false, isDown = false } = {}) => {
  const saved = new Map<string, string>();
  const namespace = {
    get: async (key: string) => {
      if (isDown) throw new Error("KV is down");
      return saved.get(key) ?? null;
    },
    put: async (key: string, value: string) => {
      if (isFull) throw new Error("limit reached");
      saved.set(key, value);
    },
    delete: async (key: string) => void saved.delete(key),
  };
  return { saved, namespace: namespace as unknown as KVNamespace };
};

/** R2, with the texts that are in it. */
export const memoryBucket = (
  isBroken: (key: string) => boolean = () => false,
) => {
  const files = new Map<string, string>();
  const bucket = {
    // No test that draws a picture gives someone a model here.
    head: async () => null,
    get: async (key: string) => {
      if (isBroken(key)) throw new Error("R2 is down");
      const text = files.get(key);
      if (text === undefined) return null;
      return { arrayBuffer: async () => new TextEncoder().encode(text).buffer };
    },
    put: async (key: string, bytes: ArrayBuffer | Uint8Array) =>
      void files.set(key, new TextDecoder().decode(bytes)),
    delete: async (keys: string | ReadonlyArray<string>) =>
      [keys].flat().forEach((key) => files.delete(key)),
  };
  return { files, bucket: bucket as unknown as R2Bucket };
};
