import {
  ConfigProvider,
  Context,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  Redacted,
  Scheduler,
  Scope,
} from "effect";
import { Digest, Mac, SecureRandom } from "effect/crypto";
import { FindMyWay, HttpRouter, HttpServer } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import type { SqlClient } from "effect/sql";

import { RequestDatabase } from "@runeprofile/database";

import * as AdminCalls from "./admin/admin-calls.ts";
import { Admin } from "./admin/admin.ts";
import { ClanImagesHttp } from "./clans/clan-images-http.ts";
import { ClansHttp } from "./clans/clans-http.ts";
import { PublicClansHttp } from "./clans/public-clans-http.ts";
import {
  CompetitionsHttp,
  ManageCompetitionsHttp,
} from "./competitions/competitions-http.ts";
import { ActivityMessages } from "./discord/activity-messages.ts";
import { Cards } from "./discord/cards.ts";
import { DiscordBot } from "./discord/discord-bot.ts";
import { DiscordHttp } from "./discord/discord-http.ts";
import { DiscordMessages } from "./discord/discord-messages.ts";
import { SimulateHttp } from "./discord/simulate-http.ts";
import { PublicDropRatesHttp } from "./drop-rates/public-drop-rates-http.ts";
import { GroupsHttp } from "./groups/groups-http.ts";
import { PublicGroupsHttp } from "./groups/public-groups-http.ts";
import { HiscoresHttp } from "./hiscores/hiscores-http.ts";
import { JOBS, type Jobs } from "./jobs.ts";
import { ManifestHttp } from "./manifest/manifest-http.ts";
import { MetricsHttp, MovedLeaderboards } from "./metrics/metrics-http.ts";
import { ModelUploadHttp } from "./models/model-upload-http.ts";
import { ModelsHttp } from "./models/models-http.ts";
import * as Background from "./platform/background.ts";
import { BodyLimit } from "./platform/body-limit.ts";
import { Bucket } from "./platform/bucket.ts";
import { Cors } from "./platform/cors.ts";
import { Caches, EdgeCache } from "./platform/edge-cache.ts";
import { Kv } from "./platform/kv.ts";
import * as Logs from "./platform/logs.ts";
import { httpClientLayer } from "./platform/other-sites.ts";
import { RateLimiters } from "./platform/rate-limiters.ts";
import * as RequestLog from "./platform/request-log.ts";
import { UnknownRoutes } from "./platform/unknown-routes.ts";
import { PluginHttp } from "./plugin/plugin-http.ts";
import { ProfilesHttp } from "./profiles/profiles-http.ts";
import { PublicAccountsHttp } from "./profiles/public-accounts-http.ts";
import * as PublicAccess from "./public/access.ts";
import { DocsPage } from "./public/docs-page.ts";
import * as PublicErrors from "./public/errors.ts";
import { PublicApi } from "./public/public-api.ts";
import { SearchHttp } from "./search/search-http.ts";
import { Services } from "./services.ts";
import * as Site from "./site/api.ts";
import { CustomizeHttp } from "./supporters/customize-http.ts";
import { PatreonHttp } from "./supporters/patreon-http.ts";

const SiteRoutes = HttpApiBuilder.layer(Site.Api).pipe(
  Layer.provide([
    ProfilesHttp,
    ClansHttp,
    ClanImagesHttp,
    GroupsHttp,
    SearchHttp,
    ModelsHttp,
    ModelUploadHttp,
    HiscoresHttp,
    ManifestHttp,
    MetricsHttp,
    PluginHttp,
    DiscordHttp,
    SimulateHttp,
    CustomizeHttp,
    CompetitionsHttp,
    ManageCompetitionsHttp,
    PatreonHttp,
  ]),
  Layer.provide([
    EdgeCache.layer,
    BodyLimit.layer,
    Site.RateLimits.layer,
    Site.NoStore.layer,
    Site.Failures.layer,
  ]),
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

const AllServices = Admin.layer.pipe(
  Layer.provideMerge(Services),
  Layer.provideMerge(
    ActivityMessages.layer.pipe(
      Layer.provideMerge([Cards.layer, DiscordMessages.layer]),
    ),
  ),
);

type AppServices = Layer.Success<typeof AllServices> | SqlClient.SqlClient;

const platform = (env: Env) =>
  Layer.mergeAll(
    RequestDatabase.layer,
    Kv.layer(env.KV),
    Bucket.layer(env.BUCKET),
    RateLimiters.layer({
      search: env.SEARCH_RATE_LIMIT,
      clanSearch: env.CLAN_SEARCH_RATE_LIMIT,
      customize: env.CUSTOMIZE_RATE_LIMIT,
      plugin: env.PLUGIN_RATE_LIMIT,
      hiscores: env.HISCORES_RATE_LIMIT,
      fakeProfileNews: env.FAKE_PROFILE_NEWS_RATE_LIMIT,
      public: env.V1_RATE_LIMIT,
      publicWithKey: env.V1_RATE_LIMIT_KEYED,
      publicPartner: env.V1_RATE_LIMIT_PARTNER,
    }),
    Layer.succeed(Caches, caches),
    Layer.succeed(DiscordBot, {
      applicationId: env.DISCORD_APPLICATION_ID,
      publicKey: env.DISCORD_PUBLIC_KEY,
      token: Redacted.make(env.DISCORD_TOKEN),
    }),
    Digest.layerWebCrypto,
    Mac.layerWebCrypto.pipe(Layer.provideMerge(SecureRandom.layerWebCrypto)),
    ConfigProvider.layer(ConfigProvider.fromUnknown(env)),
    httpClientLayer,
  );

/**
 * Continues fibers in microtasks. The default uses timers, which belong to one
 * request in a Worker and cost it about a millisecond each.
 */
const scheduler = new Scheduler.MixedScheduler("sync");

type IncomingRequest = Request<unknown, IncomingRequestCfProperties>;
type Work = Pick<ExecutionContext, "waitUntil">;

/** The layers are made once. Only what `begin` makes is new each time. */
export const make = (env: Env, jobs: Jobs<AppServices> = JOBS) => {
  const services = AllServices.pipe(
    Layer.provideMerge(platform(env)),
    // Requests keep it too.
    Layer.provideMerge(Layer.succeed(Scheduler.Scheduler, scheduler)),
  );
  const app = Layer.mergeAll(
    SiteRoutes,
    PublicRoutes,
    DocsPage,
    Cors,
    MovedLeaderboards,
    UnknownRoutes,
  ).pipe(Layer.provide(HttpServer.layerServices), Layer.provideMerge(services));

  const logs = Logs.make(env);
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
    const log = yield* RequestLog.make(request, logs.toSafeLine);
    const { context, end } = yield* begin(
      Context.add(logs.forRequest(request), RequestLog.RequestLog, log),
    );
    const response = yield* Effect.promise(() => handler(request, context));
    yield* log.write(response.status);
    return { response, end };
  });

  const runJobs = Effect.fnUntraced(function* (cron: string) {
    const { context, end } = yield* begin(logs.forCron(cron));
    yield* Effect.forEach(
      jobs[cron] ?? [{ what: "A cron without jobs", run: Effect.die(cron) }],
      ({ what, run }) =>
        Effect.catchCause(run, (cause) =>
          Effect.logError(`${what} failed`, cause),
        ),
      { concurrency: "unbounded", discard: true },
    ).pipe(Effect.ensuring(end), Effect.provide(context));
  });

  const runForAdmin = Effect.fnUntraced(function* <A, E>(
    call: Effect.Effect<A, E, Admin>,
  ) {
    const { context, end } = yield* begin(logs.forAdmin);
    return yield* call.pipe(Effect.ensuring(end), Effect.provide(context));
  });

  return {
    /** For the admin app, which is another worker. */
    admin: AdminCalls.make((call) =>
      runtime.runPromise(runForAdmin(call), { scheduler }),
    ),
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
