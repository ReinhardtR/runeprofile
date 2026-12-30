import {
  Context,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  Redacted,
  Scheduler,
  Scope,
} from "effect";
import { Digest } from "effect/crypto";
import {
  FetchHttpClient,
  FindMyWay,
  HttpRouter,
  HttpServer,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { RequestDatabase } from "@runeprofile/database";

import { ClanImagesHttp } from "./clans/clan-images-http.ts";
import { ClanMoments } from "./clans/clan-moments.ts";
import { ClansHttp } from "./clans/clans-http.ts";
import { Clans } from "./clans/clans.ts";
import { PublicClansHttp } from "./clans/public-clans-http.ts";
import { ActivityMessages } from "./discord/activity-messages.ts";
import { Cards } from "./discord/cards.ts";
import { DiscordBot } from "./discord/discord-bot.ts";
import { DiscordHttp } from "./discord/discord-http.ts";
import { DiscordMessages } from "./discord/discord-messages.ts";
import { SimulateHttp } from "./discord/simulate-http.ts";
import { JOBS, type Jobs } from "./jobs.ts";
import * as Background from "./platform/background.ts";
import { Bucket } from "./platform/bucket.ts";
import { Cors } from "./platform/cors.ts";
import { Caches, EdgeCache } from "./platform/edge-cache.ts";
import { Kv } from "./platform/kv.ts";
import * as Logs from "./platform/logs.ts";
import { RateLimiters } from "./platform/rate-limiters.ts";
import * as RequestLog from "./platform/request-log.ts";
import { UnknownRoutes } from "./platform/unknown-routes.ts";
import * as PublicAccess from "./public/access.ts";
import { ApiKeys } from "./public/api-keys.ts";
import { DocsPage } from "./public/docs-page.ts";
import * as PublicErrors from "./public/errors.ts";
import { PublicApi } from "./public/public-api.ts";
import * as Site from "./site/api.ts";

const SiteRoutes = HttpApiBuilder.layer(Site.Api).pipe(
  Layer.provide([ClansHttp, ClanImagesHttp, DiscordHttp, SimulateHttp]),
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

const Services = Layer.mergeAll(
  Clans.layer,
  ClanMoments.layer,
  ApiKeys.layer,
  ActivityMessages.layer.pipe(
    Layer.provideMerge([Cards.layer, DiscordMessages.layer]),
  ),
);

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
    FetchHttpClient.layer,
    Layer.succeed(DiscordBot, {
      applicationId: env.DISCORD_APPLICATION_ID,
      publicKey: env.DISCORD_PUBLIC_KEY,
      token: Redacted.make(env.DISCORD_TOKEN),
    }),
    Digest.layerWebCrypto,
  );

/**
 * Continues fibers in microtasks. The default uses timers, which belong to one
 * request in a Worker and cost it about a millisecond each.
 */
const scheduler = new Scheduler.MixedScheduler("sync");

type IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
type Work = Pick<ExecutionContext, "waitUntil">;

/** The layers are made once. Only what `begin` makes is new each time. */
export const make = (env: Env, jobs: Jobs = JOBS) => {
  const services = Services.pipe(
    Layer.provideMerge(platform(env)),
    // Requests keep it too.
    Layer.provideMerge(Layer.succeed(Scheduler.Scheduler, scheduler)),
  );
  const app = Layer.mergeAll(
    SiteRoutes,
    PublicRoutes,
    DocsPage,
    Cors,
    UnknownRoutes,
  ).pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(services));

  const runtime = ManagedRuntime.make(services);
  const { handler } = HttpRouter.toWebHandler(app, {
    memoMap: runtime.memoMap,
    disableLogger: true,
    // Otherwise "/clans/a;b" and "/CLANS/a" are the clan "a" too.
    routerConfig: {
      ...FindMyWay.strictConfig,
      decodeStaticPath: true,
      maxParamLength: 10_000,
    },
  });

  /** What one request, or one run of a cron, has for itself. */
  const begin = Effect.fnUntraced(function* (own: Context.Context<never>) {
    const scope = yield* Scope.make();
    const database = yield* Scope.provide(
      // Only this one can read it.
      RequestDatabase.forRequest(
        Redacted.make(env.HYPERDRIVE.connectionString),
      ),
      scope,
    );
    const context = Context.merge(database, own);
    const background = yield* Background.make.pipe(
      Scope.provide(scope),
      Effect.provide(context),
    );
    return {
      context: Context.add(context, Background.Background, background),
      end: Effect.andThen(background.done, Scope.close(scope, Exit.void)),
    };
  });

  const serve = Effect.fnUntraced(function* (request: IncomingRequest) {
    const log = yield* RequestLog.make(request);
    const { context, end } = yield* begin(
      Context.add(Logs.forRequest(request), RequestLog.RequestLog, log),
    );
    const response = yield* Effect.promise(() => handler(request, context));
    yield* log.write(response.status);
    return { response, end };
  });

  const runJobs = Effect.fnUntraced(function* (cron: string) {
    const { context, end } = yield* begin(Logs.forCron(cron));
    yield* Effect.forEach(
      jobs[cron] ?? [{ what: "A cron without jobs", run: Effect.die(cron) }],
      ({ what, run }) =>
        Effect.catchCause(run, (cause) =>
          Effect.logError(`${what} failed`, cause),
        ),
      { concurrency: "unbounded", discard: true },
    ).pipe(Effect.ensuring(end), Effect.provide(context));
  });

  return {
    fetch: async (request: IncomingRequest, work: Work) => {
      const served = Effect.runPromise(serve(request), { scheduler });
      // From the start, or Cloudflare stops halfway when the visitor leaves.
      work.waitUntil(
        served.then(({ end }) => Effect.runPromise(end, { scheduler })),
      );
      return (await served).response;
    },
    scheduled: ({ cron }: Pick<ScheduledController, "cron">) =>
      runtime.runPromise(runJobs(cron), { scheduler }),
  };
};
