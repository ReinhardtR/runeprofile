import {
  Clock,
  ConfigProvider,
  Context,
  Effect,
  Fiber,
  Layer,
  Schema,
} from "effect";
import { Digest, Mac, SecureRandom } from "effect/crypto";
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
type Standing = "down" | null | { skills: Numbers; kills?: Numbers };

const Message = Schema.Struct({
  embeds: Schema.Tuple([
    Schema.Struct({
      title: Schema.String,
      description: Schema.optional(Schema.String),
      fields: Schema.Array(
        Schema.Struct({ name: Schema.String, value: Schema.String }),
      ),
    }),
  ]),
});

const textOf = (body: HttpBody.HttpBody) =>
  body._tag === "Uint8Array" ? new TextDecoder().decode(body.body) : "";

const readNews = Effect.fnUntraced(function* (body: HttpBody.HttpBody) {
  const { embeds } = yield* Schema.decodeEffect(Schema.fromJsonString(Message))(
    textOf(body),
  );
  return embeds[0];
});

/** Someone in our campaign on Patreon, like it sends them. */
export const patreonMember = (
  userId: string | null,
  tiers: ReadonlyArray<string>,
  attributes: object | null = null,
) => ({
  type: "member",
  id: `member of ${userId}`,
  attributes,
  relationships: {
    currently_entitled_tiers: { data: tiers.map((id) => ({ id })) },
    user: { data: userId === null ? null : { id: userId } },
  },
});

export const TIER = { supporter: "3", clan: "6" };

const newPatreon = () => ({
  /** Who logs in there. */
  patron: null as null | {
    readonly userId: string;
    readonly tiers: ReadonlyArray<string>;
    /** Says that they are a member, but not of what. */
    readonly isCutShort?: boolean;
  },
  /** The list of members, where null is a page that fails. */
  pages: [[]] as ReadonlyArray<null | ReadonlyArray<object>>,
  /** How many members it says there are, if that isn't who is on the pages. */
  total: null as null | undefined | number,
  tiers: Object.values(TIER) as ReadonlyArray<string>,
  /** Tokens that don't work anymore. */
  refused: [] as ReadonlyArray<string>,
  asked: new Array<{ readonly path: string; readonly body: string }>(),
});

const answerOfPatreon = (
  patreon: ReturnType<typeof newPatreon>,
  { pathname, searchParams }: URL,
  body: string,
) => {
  patreon.asked.push({ path: pathname, body });
  if (pathname.endsWith("/token")) {
    const token = new URLSearchParams(body).get("refresh_token") ?? "";
    return patreon.refused.includes(token)
      ? new Response("", { status: 401 })
      : Response.json({
          access_token: "access",
          refresh_token: "next-refresh",
        });
  }
  if (pathname.endsWith("/identity") && patreon.patron) {
    const { userId, tiers, isCutShort = false } = patreon.patron;
    const { id, type, ...details } = patreonMember(userId, tiers);
    const memberships = { data: [{ id, type }] };
    return Response.json({
      data: { id: userId, relationships: { memberships } },
      included: [
        { id, type, ...(!isCutShort && details) },
        { type: "tier", id: "3" },
      ],
    });
  }
  if (pathname.endsWith("/members")) {
    const page = Number(searchParams.get("page[cursor]") ?? 0);
    const data = patreon.pages[page];
    const next = page + 1 < patreon.pages.length ? String(page + 1) : null;
    const total =
      patreon.total === null
        ? patreon.pages.flatMap((page) => page ?? []).length
        : patreon.total;
    const pagination = { cursors: { next }, total };
    if (data) return Response.json({ data, meta: { pagination } });
  }
  if (pathname.endsWith("/campaigns/77")) {
    const data = patreon.tiers.map((id) => ({ id }));
    return Response.json({ data: { relationships: { tiers: { data } } } });
  }
  return new Response("", { status: 500 });
};

const newWorld = (kv: Map<string, string>, files: Map<string, string>) => ({
  kv,
  files,
  /** One that can't be read. */
  brokenFile: null as null | string,
  /** What is posted to Discord channels. */
  posted: new Array<PlayerNews>(),
  /** What happens while something is posted there. */
  whilePosting: Effect.void as Effect.Effect<unknown>,
  takesFakeProfileNews: true,
  /** Whether our own Discord is down. */
  isNewsDown: false,
  /** What we heard about ourselves. */
  news: new Array<(typeof Message.Type.embeds)[0]>(),
  /** Requests to other sites that know players, by host. */
  asked: new Array<string>(),
  /** What the hiscores have for every name, if anything. */
  hiscores: null as Standing,
  /** What they have for only this name. */
  hiscoresOf: new Map<string, Standing>(),
  /** The names they were asked for, and when. */
  lookedUp: new Array<{ readonly name: string; readonly at: number }>(),
  /** What happens before they answer. */
  meanwhile: Effect.void as Effect.Effect<unknown>,
  /** What Wise Old Man has for every name. */
  nameChanges: null as null | ReadonlyArray<object>,
  patreon: newPatreon(),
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

    const answer = ({ hostname, searchParams }: URL) => {
      const own = world.hiscoresOf.get(searchParams.get("player") ?? "");
      const found =
        hostname === "api.wiseoldman.net"
          ? world.nameChanges
          : own === undefined
            ? world.hiscores
            : own;
      if (found === "down") return new Response("", { status: 503 });
      if (found === null) return new Response("", { status: 404 });
      return Response.json("skills" in found ? entry(found) : found);
    };
    const http = HttpClient.make(
      Effect.fnUntraced(function* (request, url) {
        const { hostname, searchParams } = url;
        if (hostname === "webhook.test") {
          if (world.isNewsDown) {
            return HttpClientResponse.fromWeb(
              request,
              Response.json({ retry_after: 1 }, { status: 429 }),
            );
          }
          world.news.push(yield* Effect.orDie(readNews(request.body)));
          return HttpClientResponse.fromWeb(
            request,
            new Response(null, { status: 204 }),
          );
        }
        world.asked.push(hostname);
        const name = searchParams.get("player");
        if (name !== null) {
          world.lookedUp.push({ name, at: yield* Clock.currentTimeMillis });
        }
        yield* world.meanwhile;
        if (hostname === "www.patreon.com") {
          return HttpClientResponse.fromWeb(
            request,
            answerOfPatreon(world.patreon, url, textOf(request.body)),
          );
        }
        return HttpClientResponse.fromWeb(request, answer(url));
      }),
    );
    return Layer.mergeAll(
      Layer.succeed(World, world),
      Kv.layer(kv.namespace),
      Bucket.layer(bucket),
      Layer.succeed(HttpClient.HttpClient, http),
      Layer.succeed(ActivityMessages, {
        post: (news) =>
          Effect.suspend(() => world.whilePosting).pipe(
            Effect.andThen(Effect.sync(() => void world.posted.push(news))),
          ),
        postAgain: () => Effect.die("Only the admin does this"),
      }),
      Digest.layerWebCrypto,
      Mac.layerWebCrypto.pipe(Layer.provideMerge(SecureRandom.layerWebCrypto)),
      RateLimiters.layer({
        search: noLimit,
        clanSearch: noLimit,
        customize: noLimit,
        plugin: noLimit,
        hiscores: noLimit,
        fakeProfileNews: {
          limit: async () => ({ success: world.takesFakeProfileNews }),
        },
        public: noLimit,
        publicWithKey: noLimit,
        publicPartner: noLimit,
      }),
      ConfigProvider.layer(
        ConfigProvider.fromUnknown({
          CLAN_REVIEW_WEBHOOK_URL: "https://webhook.test",
          PATREON_CLIENT_ID: "client",
          PATREON_CLIENT_SECRET: "client-secret",
          PATREON_WEBHOOK_SECRET: "webhook-secret",
          PATREON_CAMPAIGN_ID: "77",
          PATREON_SUPPORTER_TIER_ID: TIER.supporter,
          PATREON_CLAN_TIER_ID: TIER.clan,
          PATREON_CREATOR_REFRESH_TOKEN: "first-refresh",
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

/** Our own Discord takes nothing until this is done, or gave up. */
export const whileNewsIsDown = Effect.fnUntraced(function* <A, E, R>(
  work: Effect.Effect<A, E, R>,
) {
  const world = yield* World;
  world.isNewsDown = true;
  const working = yield* Effect.forkChild(work);
  while (working.pollUnsafe() === undefined) {
    yield* sleep(3);
    yield* TestClock.adjust("250 millis");
  }
  yield* Fiber.join(working);
  world.isNewsDown = false;
});
