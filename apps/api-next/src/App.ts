import {
  Context,
  Effect,
  Exit,
  Layer,
  Redacted,
  Scheduler,
  Scope,
} from "effect";
import { Digest } from "effect/crypto";
import { FindMyWay, HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { RequestDatabase } from "@runeprofile/database";

import { ClanImagesHttp } from "./clans/ClanImagesHttp.ts";
import { ClanMoments } from "./clans/ClanMoments.ts";
import { Clans } from "./clans/Clans.ts";
import { ClansHttp } from "./clans/ClansHttp.ts";
import { PublicClansHttp } from "./clans/PublicClansHttp.ts";
import * as Background from "./platform/Background.ts";
import { Bucket } from "./platform/Bucket.ts";
import { Cors } from "./platform/Cors.ts";
import { Caches, EdgeCache } from "./platform/EdgeCache.ts";
import { Kv } from "./platform/Kv.ts";
import * as Logs from "./platform/Logs.ts";
import { RateLimiters } from "./platform/RateLimiters.ts";
import * as RequestLog from "./platform/RequestLog.ts";
import { UnknownRoutes } from "./platform/UnknownRoutes.ts";
import * as PublicAccess from "./public/Access.ts";
import { ApiKeys } from "./public/ApiKeys.ts";
import { DocsPage } from "./public/DocsPage.ts";
import * as PublicErrors from "./public/Errors.ts";
import { PublicApi } from "./public/PublicApi.ts";
import * as Site from "./site/Api.ts";

const SiteRoutes = HttpApiBuilder.layer(Site.Api).pipe(
  Layer.provide([ClansHttp, ClanImagesHttp]),
  Layer.provide([EdgeCache.layer, Site.Failures.layer]),
);

const PublicRoutes = HttpApiBuilder.layer(PublicApi, {
  openapiPath: "/v1/openapi.json",
}).pipe(
  Layer.provide(PublicClansHttp),
  Layer.provide([
    EdgeCache.layer,
    PublicAccess.RateLimits.layer,
    PublicAccess.ApiKeyAuth.layer,
    PublicErrors.Failures.layer,
  ]),
);

const Services = Layer.mergeAll(Clans.layer, ClanMoments.layer, ApiKeys.layer);

const platform = (env: Env) =>
  Layer.mergeAll(
    RequestDatabase.layer,
    Kv.layer(env.KV),
    Bucket.layer(env.BUCKET),
    RateLimiters.layer({
      public: env.V1_RATE_LIMIT,
      publicWithKey: env.V1_RATE_LIMIT_KEYED,
      publicPartner: env.V1_RATE_LIMIT_PARTNER,
    }),
    Layer.succeed(Caches, caches),
    Digest.layerWebCrypto,
  );

/**
 * Continues fibers in microtasks. The default uses timers, which belong to one
 * request in a Worker and cost it about a millisecond each.
 */
const scheduler = new Scheduler.MixedScheduler("sync");

/** All of this is made once. Only what `serve` makes is new for a request. */
const app = (env: Env) =>
  Layer.mergeAll(SiteRoutes, PublicRoutes, DocsPage, Cors, UnknownRoutes).pipe(
    Layer.provide(Services),
    Layer.provide(platform(env)),
    Layer.provide(HttpServer.layerServices),
    // Requests keep it too.
    Layer.provideMerge(Layer.succeed(Scheduler.Scheduler, scheduler)),
  );

type IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
type Work = Pick<ExecutionContext, "waitUntil">;

export const make = (env: Env) => {
  const { handler } = HttpRouter.toWebHandler(app(env), {
    disableLogger: true,
    // Otherwise "/clans/a;b" and "/CLANS/a" are the clan "a" too.
    routerConfig: {
      ...FindMyWay.strictConfig,
      decodeStaticPath: true,
      maxParamLength: 10_000,
    },
  });
  const serve = Effect.fnUntraced(function* (request: IncomingRequest) {
    const scope = yield* Scope.make();
    const log = yield* RequestLog.make(request);
    const database = yield* Scope.provide(
      // Only a request can read this one.
      RequestDatabase.forRequest(
        Redacted.make(env.HYPERDRIVE.connectionString),
      ),
      scope,
    );
    const context = database.pipe(
      Context.merge(Logs.forRequest(request)),
      Context.add(RequestLog.RequestLog, log),
    );
    const background = yield* Background.make.pipe(
      Scope.provide(scope),
      Effect.provide(context),
    );

    const response = yield* Effect.promise(() =>
      handler(request, Context.add(context, Background.Background, background)),
    );

    yield* log.write(response.status);
    return {
      response,
      rest: Effect.andThen(background.done, Scope.close(scope, Exit.void)),
    };
  });

  return {
    fetch: async (request: IncomingRequest, work: Work) => {
      const served = Effect.runPromise(serve(request), { scheduler });
      // From the start, or Cloudflare stops halfway when the visitor leaves.
      work.waitUntil(
        served.then(({ rest }) => Effect.runPromise(rest, { scheduler })),
      );
      return (await served).response;
    },
  };
};
