import { Array, Effect, Fiber, Schedule, Schema } from "effect";
import {
  FormData,
  Log,
  LogLevel,
  Miniflare,
  Response,
  type V4MiniflareOptions,
  convertV4MiniflareOptions,
} from "miniflare";

import type { Bundle } from "./bundle.ts";
import type { Change, Copy } from "./copies.ts";
import * as Sites from "./sites.ts";
import { type Note, Outcome, type Step } from "./step.ts";

export interface Request {
  readonly method: string;
  readonly path: string;
  readonly headers?: { readonly [name: string]: string };
  readonly body?: string | FormData;
}
/** What Cloudflare calls when it's time. */
export interface Cron {
  readonly cron: string;
}
export type Play = Request | Cron;

export interface Answer {
  readonly status: number;
  readonly headers: { readonly [name: string]: string | undefined };
  readonly body: unknown;
}

/** Everything a step did on one side. */
export interface Happened {
  readonly answers: ReadonlyArray<Answer>;
  readonly changes: ReadonlyArray<Change>;
  readonly notes: ReadonlyArray<Note>;
  readonly calls: ReadonlyArray<Sites.Call>;
  /** How long the answers took, without the work after them. For a cron all of it. */
  readonly milliseconds: number;
  /** Where the next step goes on counting. */
  readonly ids: number;
}

export interface Side {
  readonly copy: Copy;
  readonly sites: Sites.Sites;
  readonly play: (
    plays: ReadonlyArray<Play>,
    step: Omit<Step, "cron" | "isHead">,
    /** All at once: the first is still busy with this player when the next comes. */
    togetherFor: string | undefined,
  ) => Effect.Effect<Happened>;
  /** Straight into the storage, without writing it down. */
  readonly putKv: (key: string, value: string) => Effect.Effect<void>;
  readonly putFile: (
    key: string,
    bytes: Uint8Array,
    type: string,
  ) => Effect.Effect<void>;
  readonly forget: (keys: Iterable<string>) => Effect.Effect<void>;
}

/** What Cloudflare adds to a request. Miniflare would ask Cloudflare for it. */
const CF = { colo: "TWN", country: "NL", httpProtocol: "HTTP/2" };
const ORIGIN = "https://api.runeprofile.com";

const TEXT = /json|text|xml|javascript/;

const readAnswer = ({ status, headers, body }: Outcome): Answer => {
  const grouped = Array.groupBy(headers, ([name]) => name.toLowerCase());
  const joined = Object.fromEntries(
    Object.entries(grouped).map(([name, all]) => [
      name,
      all.map(([, value]) => value).join("\n"),
    ]),
  );
  const bytes = Buffer.from(body, "base64");
  const type = joined["content-type"] ?? "text";
  return {
    status,
    headers: joined,
    body: TEXT.test(type)
      ? Sites.parseText(bytes.toString("utf8"))
      : Sites.hashOf(bytes),
  };
};

/** An API in Cloudflare's own runtime, with storage and data of its own. */
export const make = Effect.fn("Side.make")(function* (
  bundle: Bundle,
  copy: Copy,
) {
  const sites = yield* Sites.make;
  const run = Effect.runPromiseWith(yield* Effect.context<never>());
  const options: V4MiniflareOptions = {
    ...bundle.worker,
    name: "api",
    hyperdrives: Object.fromEntries(
      bundle.databases.map((binding) => [binding, copy.url]),
    ),
    outboundService: (request) =>
      run(
        Effect.map(
          sites.ask(request),
          ({ status, headers, body }) =>
            new Response(body, { status, headers }),
        ),
      ),
    stripCfConnectingIp: false,
    cf: CF,
    telemetry: { enabled: false },
    log: new Log(LogLevel.NONE),
    handleStructuredLogs: () => {},
  };
  const miniflare = yield* Effect.acquireRelease(
    Effect.sync(() => new Miniflare(convertV4MiniflareOptions(options))),
    (miniflare) => Effect.promise(() => miniflare.dispose()),
  );
  const [kv, bucket] = yield* Effect.promise(() =>
    Promise.all([
      miniflare.getKVNamespace(bundle.kv[0] ?? ""),
      miniflare.getR2Bucket(bundle.buckets[0] ?? ""),
    ]),
  );

  const send = Effect.fnUntraced(function* (
    play: Play,
    step: Omit<Step, "cron" | "isHead">,
  ) {
    const isCron = "cron" in play;
    if (isCron && !bundle.crons.includes(play.cron)) {
      return yield* Effect.die(`There is no cron trigger "${play.cron}"`);
    }
    const isHead = !isCron && play.method === "HEAD";
    const told: Step = { ...step, cron: isCron ? play.cron : null, isHead };
    const response = yield* Effect.promise(() =>
      miniflare.dispatchFetch(ORIGIN + (isCron ? "/" : play.path), {
        method: isCron || isHead ? "GET" : play.method,
        headers: {
          ...(isCron ? {} : play.headers),
          "x-twin-step": JSON.stringify(told),
        },
        body: isCron ? null : (play.body ?? null),
        redirect: "manual",
      }),
    );
    const json = yield* Effect.promise(() => response.text());
    return yield* Schema.decodeEffect(Schema.fromJsonString(Outcome))(json);
  }, Effect.orDie);

  const sendTogether = (
    plays: ReadonlyArray<Play>,
    step: Omit<Step, "cron" | "isHead">,
    accountId: string,
  ) =>
    copy.hold(accountId, (release) =>
      Effect.gen(function* () {
        const sent: Array<Fiber.Fiber<Outcome>> = [];
        for (const play of plays) {
          const fiber = yield* Effect.forkChild(send(play, step));
          sent.push(fiber);
          const isWaiting = Effect.map(
            copy.countBlocked,
            (blocked) =>
              fiber.pollUnsafe() !== undefined || blocked >= sent.length,
          );
          yield* Effect.repeat(isWaiting, {
            until: (waits) => waits,
            schedule: Schedule.spaced("10 millis"),
          });
        }
        yield* release;
        return yield* Fiber.joinAll(sent);
      }),
    );

  const side: Side = {
    copy,
    sites,
    play: Effect.fnUntraced(function* (plays, step, togetherFor) {
      const outcomes =
        togetherFor === undefined
          ? yield* Effect.forEach(plays, (play) => send(play, step))
          : yield* sendTogether(plays, step, togetherFor);
      return {
        answers: outcomes.map(readAnswer),
        changes: yield* copy.changes,
        notes: outcomes.flatMap(({ notes }) => notes),
        calls: yield* sites.calls,
        milliseconds: Math.max(...outcomes.map((o) => o.milliseconds)),
        ids: Math.max(...outcomes.map((o) => o.ids)),
      };
    }),
    putKv: (key, value) => Effect.promise(() => kv.put(key, value)),
    putFile: (key, bytes, type) =>
      Effect.asVoid(
        Effect.promise(() =>
          bucket.put(key, bytes, { httpMetadata: { contentType: type } }),
        ),
      ),
    forget: (keys) =>
      Effect.forEach(keys, (key) => Effect.promise(() => kv.delete(key)), {
        discard: true,
      }),
  };
  return side;
});
