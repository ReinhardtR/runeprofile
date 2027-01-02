import { assert, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";

import { Postgres } from "@runeprofile/database/testing";

import { ClanMoments } from "../clans/clan-moments.ts";
import { Clans } from "../clans/clans.ts";
import { BodyLimit } from "../platform/body-limit.ts";
import { Caches, EdgeCache } from "../platform/edge-cache.ts";
import { Kv } from "../platform/kv.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { Api, Failures, NoStore, RateLimits } from "../site/api.ts";
import { asRequest, memoryKv } from "../testing/request.ts";
import { insertMember } from "../testing/rows.ts";
import { EventLeaderboards } from "./event-leaderboards.ts";
import { MetricsHttp } from "./metrics-http.ts";

const TestLayer = MetricsHttp.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      EdgeCache.layer,
      BodyLimit.layer,
      RateLimits.layer,
      Failures.layer,
      NoStore.layer,
    ),
  ),
  Layer.provide([
    Clans.layer,
    Layer.succeed(ClanMoments, { get: () => Effect.die("No moments") }),
    EventLeaderboards.layer(null),
    Layer.succeed(Caches, { open: () => Promise.reject(new Error("None")) }),
    Layer.succeed(RateLimiters, { allows: () => Effect.succeed(true) }),
  ]),
  Layer.provide(Layer.suspend(() => Kv.layer(memoryKv().namespace))),
  Layer.provideMerge(Layer.merge(Postgres.layer, HttpServer.layerServices)),
);

it.effect("the example clan does without its moments, but not for long", () =>
  Effect.gen(function* () {
    yield* insertMember("Example");
    const client = yield* HttpApiTest.groups(Api, ["metrics"]);
    const { answer } = yield* asRequest(
      client.metrics.exampleClan({ responseMode: "decoded-and-response" }),
    );
    const [{ clan, moments }, { headers }] = answer;
    assert.strictEqual(clan.total, 1);
    assert.deepStrictEqual(moments, []);
    assert.strictEqual(headers["cache-control"], "public, max-age=60");
  }).pipe(Effect.provide(TestLayer)),
);
