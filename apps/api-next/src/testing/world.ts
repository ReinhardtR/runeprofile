import { Clock, ConfigProvider, Context, Effect, Layer, Schema } from "effect";
import { Digest } from "effect/crypto";
import { type HttpBody, HttpClient, HttpClientResponse } from "effect/http";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { Sync } from "@runeprofile/contract/site/plugin";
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
import { asRequest, memoryBucket, memoryKv } from "./request.ts";
import { accountIdOf } from "./rows.ts";

type Numbers = { readonly [key: string]: number };

const Message = Schema.Struct({
  embeds: Schema.Tuple([
    Schema.Struct({
      title: Schema.String,
      fields: Schema.Array(
        Schema.Struct({ name: Schema.String, value: Schema.String }),
      ),
    }),
  ]),
});

const readNews = Effect.fnUntraced(function* (body: HttpBody.HttpBody) {
  const text = body._tag === "Uint8Array" ? body.body : new Uint8Array();
  const { embeds } = yield* Schema.decodeEffect(Schema.fromJsonString(Message))(
    new TextDecoder().decode(text),
  );
  return embeds[0];
});

const newWorld = (kv: Map<string, string>, files: Map<string, string>) => ({
  kv,
  files,
  /** One that can't be read. */
  brokenFile: null as null | string,
  /** What is posted to Discord channels. */
  posted: new Array<PlayerNews>(),
  /** What we heard about ourselves. */
  news: new Array<(typeof Message.Type.embeds)[0]>(),
  /** Requests to other sites that know players, by host. */
  asked: new Array<string>(),
  /** What the hiscores have for every name, if anything. */
  hiscores: null as "down" | null | { skills: Numbers; kills?: Numbers },
  /** What happens before they answer. */
  meanwhile: Effect.void as Effect.Effect<unknown>,
  /** What Wise Old Man has for every name. */
  nameChanges: null as null | ReadonlyArray<object>,
});

const entry = ({
  skills,
  kills = {},
}: {
  skills: Numbers;
  kills?: Numbers;
}) => ({
  skills: Object.entries(skills).map(([name, xp]) => ({ name, xp })),
  activities: Object.entries(kills).map(([name, score]) => ({ name, score })),
});

const noLimit = { limit: async () => ({ success: true }) };

/** All that is outside our code and our database. */
export class World extends Context.Service<
  World,
  ReturnType<typeof newWorld>
>()("runeprofile/testing/World") {}

/** Runs once another site is asked something, before it answers. */
export const whenAsked = Effect.fnUntraced(function* <A, E, R>(
  work: Effect.Effect<A, E, R>,
) {
  const world = yield* World;
  const context = yield* Effect.context<R>();
  world.meanwhile = work.pipe(Effect.provide(context), Effect.orDie);
});

const Outside = Layer.unwrap(
  Effect.sync(() => {
    const kv = memoryKv();
    const { files, bucket } = memoryBucket((key) => key === world.brokenFile);
    const world = newWorld(kv.saved, files);

    const answer = (host: string) => {
      const found =
        host === "api.wiseoldman.net" ? world.nameChanges : world.hiscores;
      if (found === "down") return new Response("", { status: 503 });
      if (found === null) return new Response("", { status: 404 });
      return Response.json("skills" in found ? entry(found) : found);
    };
    const http = HttpClient.make(
      Effect.fnUntraced(function* (request, { hostname }) {
        if (hostname === "webhook.test") {
          world.news.push(yield* Effect.orDie(readNews(request.body)));
          return HttpClientResponse.fromWeb(
            request,
            new Response(null, { status: 204 }),
          );
        }
        world.asked.push(hostname);
        yield* world.meanwhile;
        return HttpClientResponse.fromWeb(request, answer(hostname));
      }),
    );
    return Layer.mergeAll(
      Layer.succeed(World, world),
      Kv.layer(kv.namespace),
      Bucket.layer(bucket),
      Layer.succeed(HttpClient.HttpClient, http),
      Layer.succeed(ActivityMessages, {
        post: (news) => Effect.sync(() => void world.posted.push(news)),
      }),
      Digest.layerWebCrypto,
      RateLimiters.layer({
        search: noLimit,
        public: noLimit,
        publicWithKey: noLimit,
        publicPartner: noLimit,
      }),
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          CLAN_REVIEW_WEBHOOK_URL: "https://webhook.test",
        }),
      ),
    );
  }),
);

/** Postgres has a clock of its own, which can't be moved. */
const RealTime = Layer.effectDiscard(
  Effect.flatMap(
    TestClock.withLive(Clock.currentTimeMillis),
    TestClock.setTime,
  ),
);

/** All services on their own database, in a world of their own. */
export const TestLayer = Services.pipe(
  Layer.provideMerge(Outside),
  Layer.provideMerge(Postgres.layer),
  Layer.provideMerge(RealTime),
);
export type TestServices = Layer.Success<typeof TestLayer>;

export const ME = accountIdOf("me");

/** So nothing is looked up on the hiscores. */
export const KILLS = { killCounts: { zulrah: 5 } };

type Body = Partial<Record<keyof typeof Sync.Encoded, unknown>>;

/** A request with a sync, from the start to the work after it. */
export const sync = Effect.fnUntraced(function* (body: Body = {}) {
  const payload = yield* Schema.decodeUnknownEffect(Sync)({
    id: ME,
    username: "Me",
    accountType: 0,
    items: {},
    quests: {},
    skills: { Attack: 1_000_000 },
    ...KILLS,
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
