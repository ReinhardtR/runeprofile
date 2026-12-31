import { Clock, ConfigProvider, Effect, Layer, Redacted, Schema } from "effect";
import { Digest } from "effect/crypto";
import { HttpClient, HttpClientResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { Sync } from "@runeprofile/contract/site/plugin";
import * as Database from "@runeprofile/database";
import { Postgres } from "@runeprofile/database/testing";

import {
  ActivityMessages,
  type PlayerNews,
} from "../discord/activity-messages.ts";
import { Bucket } from "../platform/bucket.ts";
import { Kv } from "../platform/kv.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { Services } from "../services.ts";
import { reportOf } from "../syncs/report.ts";
import { Syncs } from "../syncs/syncs.ts";
import { asRequest } from "./request.ts";

type Meanwhile = (action: string, key: string) => Effect.Effect<void>;

const calm = () => ({
  /** Every value that a key ever had, the last one first. */
  kv: new Map<string, Array<string | null>>(),
  files: new Map<string, string>(),
  posted: new Array<PlayerNews>(),
  /** What the hiscores have for a name. */
  hiscores: (() => null) as (name: string) => null | object,
  /** Runs before each of them. It can wait, or fail. */
  onKv: (() => Effect.void) as Meanwhile,
  onFile: (() => Effect.void) as Meanwhile,
  /** Which of the values that a key ever had is read. */
  staleness: () => 0,
});

/** Everything outside, that a test can slow down or break. */
export const outside = calm();

const write = (key: string, value: string | null) => {
  const values = outside.kv.get(key) ?? [];
  values.unshift(value);
  outside.kv.set(key, values);
};
const kv = {
  get: async (key: string) => {
    await Effect.runPromise(outside.onKv("get", key));
    const values = outside.kv.get(key) ?? [];
    return values[Math.min(outside.staleness(), values.length - 1)] ?? null;
  },
  put: async (key: string, value: string) => {
    await Effect.runPromise(outside.onKv("put", key));
    write(key, value);
  },
  delete: async (key: string) => {
    await Effect.runPromise(outside.onKv("delete", key));
    write(key, null);
  },
} as unknown as KVNamespace;

const bucket = {
  get: async (key: string) => {
    await Effect.runPromise(outside.onFile("get", key));
    const text = outside.files.get(key);
    return text === undefined
      ? null
      : { arrayBuffer: async () => new TextEncoder().encode(text).buffer };
  },
  put: async (key: string, bytes: ArrayBuffer | Uint8Array) => {
    await Effect.runPromise(outside.onFile("put", key));
    outside.files.set(key, new TextDecoder().decode(bytes));
  },
  delete: async (keys: string | ReadonlyArray<string>) => {
    for (const key of [keys].flat()) {
      await Effect.runPromise(outside.onFile("delete", key));
      outside.files.delete(key);
    }
  },
} as unknown as R2Bucket;

const noLimit = { limit: async () => ({ success: true }) };

const Outside = Layer.mergeAll(
  Kv.layer(kv),
  Bucket.layer(bucket),
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        const found = outside.hiscores(url.searchParams.get("player") ?? "");
        return HttpClientResponse.fromWeb(
          request,
          found ? Response.json(found) : new Response("", { status: 404 }),
        );
      }),
    ),
  ),
  Layer.succeed(ActivityMessages, {
    post: (news) => Effect.sync(() => void outside.posted.push(news)),
  }),
  Digest.layerWebCrypto,
  RateLimiters.layer({
    public: noLimit,
    publicWithKey: noLimit,
    publicPartner: noLimit,
  }),
  ConfigProvider.layer(ConfigProvider.fromUnknown({})),
);

const RealTime = Layer.effectDiscard(
  Effect.flatMap(
    TestClock.withLive(Clock.currentTimeMillis),
    TestClock.setTime,
  ),
);

/** Room for many requests at once: each has its own connections for real. */
const Pool = Layer.unwrap(
  Effect.map(Postgres.url, (url) =>
    Database.Database.layer(Redacted.make(url), {
      maxConnections: 40,
      idleTimeout: "Infinity",
      connectTimeout: "Infinity",
    }),
  ),
);

/** The app, where syncs, bans and the like really run at the same time. */
export const RaceLayer = Services.pipe(
  Layer.provideMerge(Outside),
  Layer.provideMerge(Pool),
  Layer.provideMerge(RealTime),
  Layer.provideMerge(
    Layer.effectDiscard(Effect.sync(() => Object.assign(outside, calm()))),
  ),
);

type Body = { readonly [key: string]: unknown };

export const syncOf = Effect.fnUntraced(function* (body: Body) {
  const payload = yield* Schema.decodeUnknownEffect(Sync)({
    accountType: 0,
    items: {},
    quests: {},
    skills: { Attack: 1_000_000 },
    killCounts: { zulrah: 5 },
    ...body,
  });
  const syncs = yield* Syncs;
  const { answer } = yield* asRequest(syncs.sync(reportOf(payload)));
  return answer;
});

/** Every row saved in the table takes half a second, inside the transaction. */
export const makeSlow = Effect.fnUntraced(function* (table: string) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    create or replace function slow() returns trigger language plpgsql
    as $$ begin perform pg_sleep(0.5); return new; end $$
  `;
  yield* sql`
    create trigger slow before insert on ${sql(table)}
    for each row execute function slow()
  `;
});

/** Waits for real: what runs at the same time gets this far first. */
export const sleep = (ms: number) => TestClock.withLive(Effect.sleep(ms));
