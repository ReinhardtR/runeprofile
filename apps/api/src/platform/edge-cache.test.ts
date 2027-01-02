import { assert, it } from "@effect/vitest";
import { Effect, Fiber, Layer } from "effect";
import { HttpClient, HttpClientResponse, HttpServer } from "effect/http";
import { HttpApiTest } from "effect/http-api";
import { TestClock } from "effect/testing";

import { HiscoresHttp } from "../hiscores/hiscores-http.ts";
import { Api, Failures, NoStore, RateLimits } from "../site/api.ts";
import { asRequest } from "../testing/request.ts";
import { BodyLimit } from "./body-limit.ts";
import { Caches, EdgeCache } from "./edge-cache.ts";
import { OtherSites } from "./other-sites.ts";
import { RateLimiters } from "./rate-limiters.ts";

const hiscores = HttpClient.make((request) =>
  Effect.succeed(
    HttpClientResponse.fromWeb(
      request,
      Response.json({ skills: [], activities: [] }),
    ),
  ),
);

/** Asks for the hiscores, with a cache that answers this. */
const askFor = (match: () => Promise<Response | undefined>) =>
  Effect.gen(function* () {
    const client = yield* HttpApiTest.groups(Api, ["hiscores"]);
    return yield* asRequest(
      client.hiscores.get({
        params: { leaderboard: "normal", username: "Example" },
      }),
    );
  }).pipe(
    Effect.provide(
      HiscoresHttp.pipe(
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
          Layer.succeed(Caches, {
            open: async () =>
              ({ match, put: async () => {} }) as unknown as Cache,
          }),
          Layer.succeed(RateLimiters, { allows: () => Effect.succeed(true) }),
        ]),
        Layer.provideMerge(HttpServer.layerServices),
      ),
    ),
  );

it.effect("waits for the cache when the worker is behind", () =>
  Effect.gen(function* () {
    const { answer } = yield* askFor(async () => undefined);
    const { promise, resolve } = Promise.withResolvers<Response>();
    const asking = yield* Effect.forkChild(askFor(() => promise));
    yield* TestClock.adjust("8 seconds");
    resolve(Response.json(answer));
    const { logged } = yield* Fiber.join(asking);
    assert.strictEqual(logged.cache_status, "hit");
  }),
);

it.effect("does without a cache that hangs", () =>
  Effect.gen(function* () {
    const hanging = Promise.withResolvers<undefined>().promise;
    const asking = yield* Effect.forkChild(askFor(() => hanging));
    yield* TestClock.adjust("10 seconds");
    const { logged } = yield* Fiber.join(asking);
    assert.strictEqual(logged.cache_status, "miss");
  }),
);
