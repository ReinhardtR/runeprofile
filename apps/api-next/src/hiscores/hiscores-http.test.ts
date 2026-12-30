import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { HttpClient, HttpClientResponse, HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";

import { Caches, EdgeCache } from "../platform/edge-cache.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { Api, Failures, SearchLimit } from "../site/api.ts";
import { HiscoresHttp } from "./hiscores-http.ts";

const EMPTY = { skills: [], activities: [] };

/** Never answers for someone who is called Slow. */
const hiscores = HttpClient.make((request, url) =>
  url.searchParams.get("player") === "Slow"
    ? Effect.never
    : Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(EMPTY))),
);

const TestLayer = HiscoresHttp.pipe(
  Layer.provideMerge(
    Layer.mergeAll(EdgeCache.layer, SearchLimit.layer, Failures.layer),
  ),
  Layer.provide([
    Layer.succeed(HttpClient.HttpClient, hiscores),
    Layer.succeed(Caches, { open: () => Promise.reject(new Error("None")) }),
    Layer.succeed(RateLimiters, { allows: () => Effect.succeed(true) }),
  ]),
  Layer.provideMerge(HttpServer.layerServices),
);

it.effect("hiscores that hang don't keep those of others", () =>
  Effect.gen(function* () {
    const client = yield* HttpApiTest.groups(Api, ["hiscores"]);
    const usernames = ["Example", "Slow"];
    const asking = yield* Effect.forkChild(
      client.hiscores.batch({ payload: { usernames, leaderboard: "normal" } }),
    );
    yield* TestClock.adjust("20 seconds");
    assert.deepStrictEqual(yield* Fiber.join(asking), {
      Example: EMPTY,
      Slow: null,
    });
  }).pipe(Effect.provide(TestLayer)),
);
