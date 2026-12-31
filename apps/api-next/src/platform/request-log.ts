import { Clock, Console, Context, Effect, Random, Ref } from "effect";
import { Hex } from "effect/encoding";

import type { AccountId } from "@runeprofile/domain/account";

import { hideAccountIds } from "./hide-account-ids.ts";

type Fields = { readonly [field: string]: unknown };

/** Of the fast reads that went well. Polling makes millions a day. */
const SAMPLE_RATE = 0.05;
const SLOW_MS = 1000;
const READS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RequestLog {
  readonly add: (fields: Fields) => Effect.Effect<void>;
  readonly write: (status: number) => Effect.Effect<void>;
}

/** One line in the logs per request, with everything there is to know. */
export const RequestLog = Context.Reference<RequestLog>(
  "runeprofile/RequestLog",
  {
    defaultValue: () => ({ add: () => Effect.void, write: () => Effect.void }),
  },
);

/** Adds to the line of the request that this runs in. */
export const addToLog = (fields: Fields) =>
  RequestLog.use((log) => log.add(fields));

/**
 * Who it is about, without the id. This gives the same in the database:
 * `left(encode(sha256(id::bytea), 'hex'), 12)`.
 */
export const addAccountToLog = Effect.fnUntraced(function* (id: AccountId) {
  const hash = yield* Effect.promise(() =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)),
  );
  yield* addToLog({ account: Hex.encode(new Uint8Array(hash)).slice(0, 12) });
});

const WORD = /^[a-z0-9._-]{0,20}$/;

/**
 * For a path that we don't know, where someone's id or token can be anywhere.
 * Those have capitals or are longer.
 */
const wordsOf = (path: string) =>
  path
    .split("/")
    .map((part) => (WORD.test(part) ? part : "…"))
    .join("/");

/** Never logs where a player is: no country, and no IP address. */
export const make = Effect.fnUntraced(function* (
  request: Request<unknown, { readonly colo?: string }>,
) {
  const start = yield* Clock.currentTimeMillis;
  const added = yield* Ref.make<Fields>({});

  const write = Effect.fnUntraced(function* (status: number) {
    const { method, headers } = request;
    const duration = (yield* Clock.currentTimeMillis) - start;
    const isKept = status >= 400 || duration >= SLOW_MS || !READS.has(method);
    const sampleRate = isKept ? 1 : SAMPLE_RATE;
    if ((yield* Random.next) >= sampleRate) return;
    const line = {
      event: "http_request",
      method,
      path: wordsOf(new URL(request.url).pathname),
      status,
      duration_ms: duration,
      sample_rate: sampleRate,
      ray: headers.get("cf-ray"),
      // The data center that answered. Each has its own edge cache.
      colo: request.cf?.colo ?? null,
      user_agent: headers.get("user-agent"),
      ...(yield* Ref.get(added)),
    };
    yield* Console.log(hideAccountIds(line));
  });

  return {
    add: (fields) => Ref.update(added, (known) => ({ ...known, ...fields })),
    write,
  } satisfies RequestLog;
});
