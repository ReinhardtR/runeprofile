import { drizzle } from "@runeprofile/db";
import { FRONTPAGE_EVENT, isFrontpageEventLive } from "@runeprofile/runescape";

import { getClanMembersWithPagination } from "~/lib/clan/get-clan-members";
import { getClanMoments } from "~/lib/clan/get-clan-moments";
import { newRouter } from "~/lib/helpers";
import { edgeCache } from "~/lib/logging";
import {
  CachedEventLeaderboards,
  eventLeaderboardsKvKey,
} from "~/lib/metrics/get-event-leaderboards";
import { getMetrics } from "~/lib/metrics/get-metrics";
import { STATUS } from "~/lib/status";

/** The clan shown on the frontpage. */
const EXAMPLE_CLAN = "The Pax";

export const metricsRouter = newRouter()
  .get(
    "/",
    edgeCache({
      // Bumped when the row-count source changed from pg_stat_user_tables to
      // pg_class — a new namespace orphans the entries holding the old counts,
      // including the SSR one cached under the service-binding hostname.
      cacheName: "metrics-v2",
      cacheControl: "public, max-age=3600, stale-while-revalidate=300",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);

      const metrics = await getMetrics(db);

      return c.json(metrics, STATUS.OK);
    },
  )
  .get(
    "/example-clan",
    // An example doesn't have to be up to date, so it is kept for hours where
    // the clan's own page keeps minutes.
    edgeCache({
      cacheName: "example-clan-v2",
      cacheControl: "public, max-age=3600, s-maxage=21600",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);

      const [clan, moments] = await Promise.all([
        getClanMembersWithPagination(db, EXAMPLE_CLAN, { limit: 5 }),
        getClanMoments({
          db,
          kv: c.env.KV,
          clanName: EXAMPLE_CLAN,
          waitUntil: (promise) => c.executionCtx.waitUntil(promise),
        }).then(
          (result) => result.moments,
          (error) => {
            console.error("Loading the example clan's moments failed:", error);
            // The clan's leaders stand in, but not for hours.
            c.header("Cache-Control", "public, max-age=60");
            return [];
          },
        ),
      ]);

      return c.json({ clan: { ...clan, name: EXAMPLE_CLAN }, moments });
    },
  )
  .get("/event-leaderboards", async (c) => {
    const empty: CachedEventLeaderboards = {
      clog: [],
      purples: [],
      updatedAt: null,
    };

    if (!FRONTPAGE_EVENT || !isFrontpageEventLive(FRONTPAGE_EVENT)) {
      return c.json(empty, STATUS.OK);
    }

    // Filled by the hourly cron (refreshEventLeaderboards) — never computed per
    // request. Until the first run after launch the boards are empty, which
    // is also what they'd show minutes into an event anyway.
    const leaderboards = await c.env.KV.get<CachedEventLeaderboards>(
      eventLeaderboardsKvKey(FRONTPAGE_EVENT),
      { type: "json", cacheTtl: 60 },
    );

    if (!leaderboards) {
      c.header("Cache-Control", "no-store");
      return c.json(empty, STATUS.OK);
    }

    c.header("Cache-Control", "public, max-age=60");
    // Entries written before updatedAt existed lack it.
    return c.json(
      { ...leaderboards, updatedAt: leaderboards.updatedAt ?? null },
      STATUS.OK,
    );
  });
