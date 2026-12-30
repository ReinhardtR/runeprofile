import { Context, Effect, Exit, Layer, Redacted, Scope } from "effect";
import { Digest } from "effect/crypto";
import { HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder, HttpApiScalar } from "effect/http-api";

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
import { RateLimiters } from "./platform/RateLimiters.ts";
import * as RequestLog from "./platform/RequestLog.ts";
import { UnknownRoutes } from "./platform/UnknownRoutes.ts";
import * as PublicAccess from "./public/Access.ts";
import { ApiKeys } from "./public/ApiKeys.ts";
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

const PublicDocs = HttpApiScalar.layerCdn(PublicApi, {
  path: "/v1/docs",
  scalar: {
    favicon: "https://runeprofile.com/favicon.ico",
    forceDarkModeState: "dark",
    authentication: { preferredSecurityScheme: "apiKey" },
    agent: { disabled: true },
  },
});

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

/** All of this is made once. Only what `serve` makes is new for a request. */
const app = (env: Env) =>
  Layer.mergeAll(
    SiteRoutes,
    PublicRoutes,
    PublicDocs,
    Cors,
    UnknownRoutes,
  ).pipe(
    Layer.provide(Services),
    Layer.provide(platform(env)),
    Layer.provide(HttpServer.layerServices),
  );

type IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
type Work = Pick<ExecutionContext, "waitUntil">;

export const make = (env: Env) => {
  const { handler } = HttpRouter.toWebHandler(app(env), {
    disableLogger: true,
  });
  const databaseUrl = Redacted.make(env.HYPERDRIVE.connectionString);

  const serve = Effect.fnUntraced(function* (request: IncomingRequest) {
    const scope = yield* Scope.make();
    const log = yield* RequestLog.make(request);
    const background = yield* Scope.provide(Background.make, scope);
    const database = yield* Scope.provide(
      RequestDatabase.forRequest(databaseUrl),
      scope,
    );

    const response = yield* Effect.promise(() =>
      handler(
        request,
        database.pipe(
          Context.add(RequestLog.RequestLog, log),
          Context.add(Background.Background, background),
        ),
      ),
    );

    yield* log.write(response.status);
    return {
      response,
      rest: Effect.andThen(background.done, Scope.close(scope, Exit.void)),
    };
  });

  return {
    fetch: async (request: IncomingRequest, work: Work) => {
      const { response, rest } = await Effect.runPromise(serve(request));
      work.waitUntil(Effect.runPromise(rest));
      return response;
    },
  };
};
