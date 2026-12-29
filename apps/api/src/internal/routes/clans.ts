import { z } from "zod";

import { drizzle } from "@runeprofile/db";

import { getClanPage } from "~/lib/clan/clan-page";
import { getClanActivities } from "~/lib/clan/get-clan-activities";
import {
  getAllClanMembers,
  getClanMembersWithPagination,
} from "~/lib/clan/get-clan-members";
import { getClanMoments } from "~/lib/clan/get-clan-moments";
import { newRouter } from "~/lib/helpers";
import { edgeCache, logFields } from "~/lib/logging";
import {
  activityTypesSchema,
  clanNameSchema,
  cursorSchema,
  directionSchema,
  limitSchema,
  validator,
} from "~/lib/validation";

export const clansRouter = newRouter()
  .get(
    "/:name",
    validator("param", z.object({ name: clanNameSchema })),
    validator(
      "query",
      z.object({
        cursor: cursorSchema,
        direction: directionSchema,
        limit: limitSchema,
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { name } = c.req.valid("param");
      const { cursor, direction, limit } = c.req.valid("query");
      logFields(c, { clan_name: name });

      const [result, page] = await Promise.all([
        getClanMembersWithPagination(db, name, { cursor, direction, limit }),
        getClanPage(db, name),
      ]);

      return c.json({
        ...result,
        name: result.members[0]?.clan.name ?? name,
        page,
      });
    },
  )
  .get(
    "/:name/members",
    validator("param", z.object({ name: clanNameSchema })),
    edgeCache({
      cacheName: "clan-members",
      cacheControl: "public, max-age=0, s-maxage=600",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { name } = c.req.valid("param");
      logFields(c, { clan_name: name });

      return c.json({ members: await getAllClanMembers(db, name) });
    },
  )
  .get(
    "/:name/moments",
    validator("param", z.object({ name: clanNameSchema })),
    // KV can lag a minute behind a refresh. Without this, every visitor in that
    // minute would start another one.
    edgeCache({
      cacheName: "clan-moments",
      cacheControl: "public, max-age=0, s-maxage=60",
    }),
    async (c) => {
      const { name } = c.req.valid("param");
      const { moments, source } = await getClanMoments({
        db: drizzle(c.env.HYPERDRIVE),
        kv: c.env.KV,
        clanName: name,
        waitUntil: (promise) => c.executionCtx.waitUntil(promise),
      });
      logFields(c, { clan_name: name, cache_status: source });

      return c.json({ moments });
    },
  )
  .get(
    "/:name/activities",
    validator("param", z.object({ name: clanNameSchema })),
    validator(
      "query",
      z.object({
        cursor: cursorSchema,
        direction: directionSchema,
        limit: limitSchema,
        activityTypes: activityTypesSchema,
      }),
    ),
    edgeCache({
      cacheName: "clan-activities",
      cacheControl: "public, max-age=0, s-maxage=600",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { name } = c.req.valid("param");
      const { cursor, direction, limit, activityTypes } = c.req.valid("query");
      logFields(c, { clan_name: name });

      const result = await getClanActivities(db, name, {
        cursor,
        direction,
        limit,
        activityTypes,
      });

      return c.json(result);
    },
  );
