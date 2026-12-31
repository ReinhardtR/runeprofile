import type { Bindings, Note, Outcome, Step } from "../step.ts";

/**
 * Runs in Cloudflare's runtime, around the bundle of an API. It gives that code
 * a clock and dice that both sides have the same of, writes down what it does,
 * and only answers when the work in the background is done too.
 */

const TIME_LIMIT = 90_000;

let now = 0;
let ids = 0;
/**
 * By size, as only one side draws for its traces too. Forgotten when the clock
 * moves, so a draw that isn't used changes nothing later.
 */
const draws = new Map<number, number>();
let caching = "";
let running = 0;
let notes: Array<Note> = [];

/* ---------- the clock and the dice ---------- */

globalThis.Date = new Proxy(Date, {
  construct: (target, args, self) =>
    Reflect.construct(target, args.length === 0 ? [now] : args, self),
  apply: (target) => String(Reflect.construct(target, [now])),
  get: (target, name) =>
    name === "now" ? () => now : Reflect.get(target, name),
});

const hex = (n: number) => n.toString(16).padStart(4, "0");
Math.random = () => 0.5;
// Easy to recognize, because the sides can give them out in another order.
crypto.randomUUID = () => `7e57${hex(++ids)}-7e57-4e57-8e57-7e577e577e57`;
crypto.getRandomValues = (array) => {
  if (array === null) return array;
  const bytes = new Uint8Array(
    array.buffer,
    array.byteOffset,
    array.byteLength,
  );
  const drawn = (draws.get(bytes.length) ?? 0) + 1;
  draws.set(bytes.length, drawn);
  const seed = `${drawn} ${now}`;
  bytes.forEach(
    (_, i) => (bytes[i] = (seed.charCodeAt(i % seed.length) + i * 17) % 256),
  );
  return array;
};

/* ---------- what it does ---------- */

const describe = (value: unknown): string => {
  if (value instanceof Error) {
    const cause = value.cause === undefined ? "" : `: ${describe(value.cause)}`;
    return `${value.name}: ${value.message}${cause}`;
  }
  return typeof value === "string" ? value : (JSON.stringify(value) ?? "");
};

const note = (added: Note) => {
  notes.push(
    running > 0
      ? added
      : { kind: "error", text: `After the end: ${JSON.stringify(added)}` },
  );
};
const noteError = (...parts: ReadonlyArray<unknown>) =>
  note({ kind: "error", text: parts.map(describe).join(" ") });

console.error = noteError;
console.warn = noteError;
console.log = () => {};
console.info = () => {};
console.debug = () => {};

// Some get handled a moment later, so it's only certain at the end.
const unhandled = new Map<unknown, unknown>();
addEventListener("unhandledrejection", ({ promise, reason }) => {
  unhandled.set(promise, reason);
});
addEventListener("rejectionhandled", ({ promise }) => {
  unhandled.delete(promise);
});

const toBase64 = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("base64");
const list = (keys: string | ReadonlyArray<string>) =>
  typeof keys === "string" ? [keys] : keys;

/** Only lets through what we know how to write down. */
const watch = <T extends object>(
  what: string,
  target: T,
  allowed: ReadonlyArray<string>,
  replaced: { readonly [name: string]: unknown },
): T =>
  new Proxy(target, {
    get: (_, name) => {
      if (typeof name === "symbol" || name === "then") return undefined;
      if (name in replaced) return replaced[name];
      const value = Reflect.get(target, name);
      if (allowed.includes(name) && typeof value === "function") {
        return value.bind(target);
      }
      noteError(`The bench doesn't know ${what}.${name}`);
      throw new Error(`The bench doesn't know ${what}.${name}`);
    },
  });

const watchKv = (what: string, kv: KVNamespace) =>
  watch(what, kv, ["get", "getWithMetadata", "list"], {
    put: async (...args: Parameters<KVNamespace["put"]>) => {
      const [key, , options] = args;
      await kv.put(...args);
      const seconds =
        options?.expirationTtl ??
        (options?.expiration && options.expiration - Math.floor(now / 1000));
      note({
        kind: "kv put",
        key,
        value: (await kv.get(key)) ?? "",
        seconds: seconds ?? null,
        metadata: options?.metadata ?? null,
      });
    },
    delete: async (key: string) => {
      note({ kind: "kv delete", key });
      await kv.delete(key);
    },
  });

const watchBucket = (what: string, bucket: R2Bucket) =>
  watch(what, bucket, ["get", "head", "list"], {
    put: async (...args: Parameters<R2Bucket["put"]>) => {
      const [key, , options] = args;
      const saved = await bucket.put(...args);
      const file = await bucket.get(key);
      note({
        kind: "file put",
        key,
        // Empty when a condition of the caller stopped it.
        bytes: saved && file ? toBase64(await file.arrayBuffer()) : null,
        metadata: {
          http: file?.httpMetadata ?? {},
          custom: file?.customMetadata ?? {},
        },
        options: Object.keys(options ?? {}).sort(),
      });
      return saved;
    },
    delete: async (keys: string | Array<string>) => {
      for (const key of list(keys)) note({ kind: "file delete", key });
      await bucket.delete(keys);
    },
  });

const watchLimit = (what: string, limiter: RateLimit) =>
  watch(what, limiter, [], {
    limit: async (options: RateLimitOptions) => {
      const outcome = await limiter.limit(options);
      note({
        kind: "rate limit",
        name: what,
        key: options.key,
        success: outcome.success,
      });
      return outcome;
    },
  });

// Cloudflare forgets what is cached as time goes by, and this clock jumps.
const openCache = caches.open.bind(caches);
caches.open = (name) => openCache(`${name} ${caching}`);

/* ---------- a step ---------- */

export const watchEnv = (env: object, bindings: Bindings) => {
  const watched: Record<string, unknown> = { ...env };
  const replace = <T>(
    names: ReadonlyArray<string>,
    by: (name: string, binding: T) => T,
  ) =>
    names.forEach((name) => (watched[name] = by(name, Reflect.get(env, name))));
  replace(bindings.kv, watchKv);
  replace(bindings.buckets, watchBucket);
  replace(bindings.limits, watchLimit);
  return watched;
};

const tooLong = async () => {
  await scheduler.wait(TIME_LIMIT);
  throw new Error(`Still busy after ${TIME_LIMIT / 1000} seconds`);
};

export const wrap = (worker: ExportedHandler, watched: object) => ({
  fetch: async (
    request: Request<unknown, IncomingRequestCfProperties>,
    _env: object,
    ctx: ExecutionContext,
  ) => {
    const step: Step = JSON.parse(request.headers.get("x-twin-step") ?? "");
    if (step.now !== null && step.now !== now) {
      now = step.now;
      draws.clear();
    }
    ids = Math.max(ids, step.ids);
    caching = step.caching;

    const background: Array<Promise<unknown>> = [];
    const context = watch("ctx", ctx, [], {
      waitUntil: (work: Promise<unknown>) => void background.push(work),
      passThroughOnException: () => {},
      props: ctx.props,
    });
    const settle = async () => {
      while (background.length > 0) {
        for (const work of await Promise.allSettled(background.splice(0))) {
          if (work.status === "rejected") {
            noteError("Failed in the background:", work.reason);
          }
        }
      }
    };

    const answer = async (): Promise<Response | undefined> => {
      if (step.cron !== null) {
        await worker.scheduled?.(
          { cron: step.cron, scheduledTime: now, noRetry: () => {} },
          watched,
          context,
        );
        return new Response(null, { status: 204 });
      }
      const headers = new Headers(request.headers);
      headers.delete("x-twin-step");
      const incoming = new Request<unknown, IncomingRequestCfProperties>(
        request,
        { headers, method: step.isHead ? "HEAD" : request.method },
      );
      return worker.fetch?.(incoming, watched, context);
    };

    running += 1;
    const start = performance.now();
    try {
      let response: Response | undefined;
      try {
        response = await Promise.race([answer(), tooLong()]);
      } catch (error) {
        noteError("Not caught:", error);
        response = new Response("The worker threw", { status: 500 });
      }
      const body = await response?.arrayBuffer();
      // The clock only moves when there was something to wait for.
      await scheduler.wait(0);
      const answered = performance.now() - start;
      await Promise.race([settle(), tooLong()]);
      // Nobody waits for the answer of a cron, and one side does all its work
      // after it.
      const milliseconds =
        step.cron === null ? answered : performance.now() - start;
      for (const reason of unhandled.values()) noteError("Unhandled:", reason);
      unhandled.clear();
      return Response.json({
        status: response?.status ?? 0,
        headers: [...(response?.headers ?? [])],
        body: toBase64(body ?? new ArrayBuffer(0)),
        milliseconds,
        notes: notes.splice(0),
        ids,
      } satisfies Outcome);
    } finally {
      running -= 1;
    }
  },
});
