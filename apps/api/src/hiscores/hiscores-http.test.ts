import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { HttpClient, HttpClientResponse, HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";

import { HiscoresError } from "@runeprofile/contract/site/errors";

import { BodyLimit } from "../platform/body-limit.ts";
import { Caches, EdgeCache } from "../platform/edge-cache.ts";
import { OtherSites } from "../platform/other-sites.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { Api, Failures, NoStore, RateLimits } from "../site/api.ts";
import { HiscoresHttp } from "./hiscores-http.ts";

const EMPTY = { skills: [], activities: [] };

/** Never answers for someone who is called Slow, and says nothing of Blank. */
const hiscores = HttpClient.make((request, url) => {
  const player = url.searchParams.get("player");
  const answer = player === "Blank" ? new Response("") : Response.json(EMPTY);
  return player === "Slow"
    ? Effect.never
    : Effect.succeed(HttpClientResponse.fromWeb(request, answer));
});

const TestLayer = HiscoresHttp.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      EdgeCache.layer,
      BodyLimit.layer,
      RateLimits.layer,
      Failures.layer,
      NoStore.layer,
    ),
  ),
  Layer.provide(OtherSites.layer),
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

it.effect("an empty answer isn't one, as it would be kept for minutes", () =>
  Effect.gen(function* () {
    const client = yield* HttpApiTest.groups(Api, ["hiscores"]);
    const error = yield* Effect.flip(
      client.hiscores.get({
        params: { leaderboard: "normal", username: "Blank" },
      }),
    );
    assert.instanceOf(error, HiscoresError);
  }).pipe(Effect.provide(TestLayer)),
);
