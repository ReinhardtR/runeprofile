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
import { FRONTPAGE_EVENT } from "@runeprofile/runescape/frontpage-event";

import { JOBS, type Jobs } from "./Jobs.ts";
import { Activities } from "./activities/Activities.ts";
import { ClanImagesHttp } from "./clans/ClanImagesHttp.ts";
import { ClanMoments } from "./clans/ClanMoments.ts";
import { Clans } from "./clans/Clans.ts";
import { ClansHttp } from "./clans/ClansHttp.ts";
import { PublicClansHttp } from "./clans/PublicClansHttp.ts";
import { PublicDropRatesHttp } from "./drop-rates/PublicDropRatesHttp.ts";
import { Groups } from "./groups/Groups.ts";
import { GroupsHttp } from "./groups/GroupsHttp.ts";
import { PublicGroupsHttp } from "./groups/PublicGroupsHttp.ts";
import { HiscoresHttp } from "./hiscores/HiscoresHttp.ts";
import { ManifestHttp } from "./manifest/ManifestHttp.ts";
import { EventLeaderboards } from "./metrics/EventLeaderboards.ts";
import { MetricsHttp } from "./metrics/MetricsHttp.ts";
import { Models } from "./models/Models.ts";
import { ModelsHttp } from "./models/ModelsHttp.ts";
import * as Background from "./platform/Background.ts";
import { Bucket } from "./platform/Bucket.ts";
import { Cors } from "./platform/Cors.ts";
import { Caches, EdgeCache } from "./platform/EdgeCache.ts";
import { Kv } from "./platform/Kv.ts";
import * as Logs from "./platform/Logs.ts";
import { RateLimiters } from "./platform/RateLimiters.ts";
import * as RequestLog from "./platform/RequestLog.ts";
import { UnknownRoutes } from "./platform/UnknownRoutes.ts";
import { Profiles } from "./profiles/Profiles.ts";
import { ProfilesHttp } from "./profiles/ProfilesHttp.ts";
import { PublicAccountsHttp } from "./profiles/PublicAccountsHttp.ts";
import * as PublicAccess from "./public/Access.ts";
import { ApiKeys } from "./public/ApiKeys.ts";
import { DocsPage } from "./public/DocsPage.ts";
import * as PublicErrors from "./public/Errors.ts";
import { PublicApi } from "./public/PublicApi.ts";
import * as Site from "./site/Api.ts";

const SiteRoutes = HttpApiBuilder.layer(Site.Api).pipe(
  Layer.provide([
    ProfilesHttp,
    ClansHttp,
    ClanImagesHttp,
    GroupsHttp,
    ModelsHttp,
    HiscoresHttp,
    ManifestHttp,
    MetricsHttp,
  ]),
  Layer.provide([EdgeCache.layer, Site.SearchLimit.layer, Site.Failures.layer]),
);

const PublicRoutes = HttpApiBuilder.layer(PublicApi, {
  openapiPath: "/v1/openapi.json",
}).pipe(
  Layer.provide([
    PublicAccountsHttp,
    PublicClansHttp,
    PublicGroupsHttp,
    PublicDropRatesHttp,
  ]),
  Layer.provide([
    EdgeCache.layer,
    PublicAccess.RateLimits.layer,
    PublicAccess.ApiKeyAuth.layer,
    PublicErrors.Failures.layer,
  ]),
);

const Services = Layer.mergeAll(
  Profiles.layer,
  Activities.layer,
  Groups.layer,
  Clans.layer,
  ClanMoments.layer,
  Models.layer,
  EventLeaderboards.layer(FRONTPAGE_EVENT),
  ApiKeys.layer,
);

const platform = (env: Env) =>
  Layer.mergeAll(
    RequestDatabase.layer,
    Kv.layer(env.KV),
    Bucket.layer(env.BUCKET),
    RateLimiters.layer({
      search: env.SEARCH_RATE_LIMIT,
      public: env.V1_RATE_LIMIT,
      publicWithKey: env.V1_RATE_LIMIT_KEYED,
      publicPartner: env.V1_RATE_LIMIT_PARTNER,
    }),
    Layer.succeed(Caches, caches),
    Digest.layerWebCrypto,
    FetchHttpClient.layer,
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
