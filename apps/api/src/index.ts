import { cors } from "hono/cors";

import { drizzle } from "@runeprofile/db";
import { FRONTPAGE_EVENT } from "@runeprofile/runescape";

import { clanImagesRouter } from "~/internal/routes/clan-images";
import { clansRouter } from "~/internal/routes/clans";
import { customizeRouter } from "~/internal/routes/customize";
import { discordRouter } from "~/internal/routes/discord";
import { groupsRouter } from "~/internal/routes/groups";
import { hiscoresRouter } from "~/internal/routes/hiscores";
import { manifestRouter } from "~/internal/routes/manifest";
import { metricsRouter } from "~/internal/routes/metrics";
import { patreonRouter } from "~/internal/routes/patreon";
import { profilesRouter } from "~/internal/routes/profiles";
import { simulateRouter } from "~/internal/routes/simulate";
import { errorHandler, newRouter } from "~/lib/helpers";
import { planHiscoreChecks, runHiscoreChecks } from "~/lib/hiscores/job";
import { wideEventLogger } from "~/lib/logging";
import { refreshEventLeaderboards } from "~/lib/metrics/get-event-leaderboards";
import { sweepStalePendingNames } from "~/lib/profiles/sweep-stale-names";
import { requestSizeLimit } from "~/lib/request-size";
import { PatreonEnv, syncPatreon } from "~/lib/supporters/patreon";
import { deleteExpiredTokens } from "~/lib/supporters/tokens";
import { publicApiV1 } from "~/public/v1/index";

// Admin-only RPC for the admin worker's service binding. A named
// entrypoint has no URL, so it is not reachable from the internet.
export { AdminRpc } from "~/internal/admin/rpc";

const siteCors = cors({
  origin: [
    "https://runeprofile.com",
    "https://www.runeprofile.com",
    "https://runeprofile.pages.dev",
    // Temporary while validating the Workers migration pre-cutover.
    "https://runeprofile-web.reinhardt.workers.dev",
    "http://localhost:3001",
  ],
  allowMethods: ["GET", "POST", "DELETE", "OPTIONS"],
});

export const app = newRouter()
  .onError(errorHandler)
  // The public API has its own, for any website. This one would answer the
  // browser's preflight before that gets to.
  .use("*", (c, next) =>
    /^\/(v1|clan-images)\//.test(c.req.path) ? next() : siteCors(c, next),
  )
  // The public API links to these.
  .use("/clan-images/*", cors({ origin: "*" }))
  .use(wideEventLogger)
  .use(requestSizeLimit)
  .route("/v1", publicApiV1)
  .route("/profiles", profilesRouter)
  .route("/clans", clansRouter)
  .route("/clan-images", clanImagesRouter)
  .route("/groups", groupsRouter)
  .route("/hiscores", hiscoresRouter)
  .route("/manifest", manifestRouter)
  .route("/metrics", metricsRouter)
  .route("/discord", discordRouter)
  .route("/customize", customizeRouter)
  .route("/patreon", patreonRouter)
  .route("/simulate", simulateRouter);

export default {
  fetch: app.fetch,
  scheduled(event, env, ctx) {
    const db = drizzle(env.HYPERDRIVE);
    // Must match the cron strings in wrangler.jsonc.
    switch (event.cron) {
      case "15 4 * * *":
        ctx.waitUntil(sweepStalePendingNames(db, env.BUCKET, env.KV));
        ctx.waitUntil(deleteExpiredTokens(db));
        ctx.waitUntil(syncPatreon(db, env.KV, env as PatreonEnv));
        ctx.waitUntil(planHiscoreChecks(db, env.KV));
        break;
      case "0 * * * *":
        ctx.waitUntil(refreshEventLeaderboards(db, env.KV, FRONTPAGE_EVENT));
        break;
      case "* * * * *":
        ctx.waitUntil(runHiscoreChecks(db, env));
        break;
    }
  },
} satisfies ExportedHandler<Env>;
