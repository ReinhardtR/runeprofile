import { Clock, Console, Context, Effect, Random, Ref } from "effect";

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
    yield* Console.log({
      event: "http_request",
      method,
      path: new URL(request.url).pathname,
      status,
      duration_ms: duration,
      sample_rate: sampleRate,
      ray: headers.get("cf-ray"),
      // The data center that answered. Each has its own edge cache.
      colo: request.cf?.colo ?? null,
      user_agent: headers.get("user-agent"),
      ...(yield* Ref.get(added)),
    });
  });

  return {
    add: (fields) => Ref.update(added, (known) => ({ ...known, ...fields })),
    write,
  } satisfies RequestLog;
});
