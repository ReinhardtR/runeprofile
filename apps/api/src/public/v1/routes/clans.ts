import { createRoute, z } from "@hono/zod-openapi";
import {
  SQL,
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lt,
  lte,
  or,
  sql,
} from "drizzle-orm";

import { accounts, activities, clanActivities, lower } from "@runeprofile/db";
import { drizzle } from "@runeprofile/db";
import {
  AccountTypes,
  type ActivityEvent,
  COLLECTION_LOG_ITEMS,
} from "@runeprofile/runescape";

import { isNotBanned } from "~/lib/bans/bans";
import { getClanPage } from "~/lib/clan/clan-page";
import { type ClanMoment, getClanMoments } from "~/lib/clan/get-clan-moments";
import { decodeCursor, encodeCursor } from "~/lib/helpers";
import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import {
  ClanActivitiesResponseSchema,
  type ClanActivity,
} from "../schemas/activities";
import {
  ClanHighlightsResponseSchema,
  ClanResponseSchema,
} from "../schemas/clans";
import {
  ActivitiesLimitQuery,
  ActivityTypesQuery,
  BadRequestResponse,
  ClanNameParam,
  CursorQuery,
  DirectionQuery,
  ErrorSchema,
  FromQuery,
  InternalErrorResponse,
  RateLimitResponse,
  ToQuery,
} from "../schemas/shared";
import { CACHE_HEADER, enrichActivity } from "../shared";

const MAX_MEMBERS_LIMIT = 100;
const DEFAULT_MEMBERS_LIMIT = 50;

const MembersLimitQuery = z.coerce
  .number()
  .int()
  .min(1)
  .max(MAX_MEMBERS_LIMIT)
  .optional()
  .default(DEFAULT_MEMBERS_LIMIT)
  .openapi({
    param: { name: "limit", in: "query" },
    description: `Number of members per page (max ${MAX_MEMBERS_LIMIT})`,
  });

// --- Route: GET /clans/:name ---
const getClanRoute = createRoute({
  method: "get",
  path: "/clans/{name}",
  tags: ["Clans"],
  summary: "Information",
  description: "Returns clan details and a paginated member list.",
  request: {
    params: z.object({ name: ClanNameParam }),
    query: z.object({
      cursor: CursorQuery,
      direction: DirectionQuery,
      limit: MembersLimitQuery,
    }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: ClanResponseSchema } },
      description: "Clan information",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Clan not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

// --- Route: GET /clans/:name/activities ---
const getClanActivitiesRoute = createRoute({
  method: "get",
  path: "/clans/{name}/activities",
  tags: ["Clans"],
  summary: "Activity feed",
  description: "Returns a paginated feed of recent clan activities.",
  request: {
    params: z.object({ name: ClanNameParam }),
    query: z.object({
      cursor: CursorQuery,
      direction: DirectionQuery,
      limit: ActivitiesLimitQuery,
      activityTypes: ActivityTypesQuery,
      from: FromQuery,
      to: ToQuery,
    }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: ClanActivitiesResponseSchema } },
      description: "Clan activity feed",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Clan not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

// --- Route: GET /clans/:name/highlights ---
const getClanHighlightsRoute = createRoute({
  method: "get",
  path: "/clans/{name}/highlights",
  tags: ["Clans"],
  summary: "Highlights",
  description:
    "Returns the clan's standouts of the last 7 days: the biggest drop, the rarest drop, the newest pet, and who made the most money and got the most collection log items. Kinds nobody qualifies for are left out. Can be up to an hour old.",
  request: { params: z.object({ name: ClanNameParam }) },
  responses: {
    200: {
      content: { "application/json": { schema: ClanHighlightsResponseSchema } },
      description: "Clan highlights",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Clan not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const clanImageUrl = (requestUrl: string, fileName: string | null) =>
  fileName && new URL(`/clan-images/${fileName}`, requestUrl).href;

const collectionLogItem = (id: number) => ({
  id,
  name: COLLECTION_LOG_ITEMS[id] ?? null,
});

function formatHighlight(moment: ClanMoment) {
  // Picked by hand: the member also holds supporter perks.
  const { username, accountType, clan } = moment.member;
  const member = { username, accountType, clan };
  switch (moment.kind) {
    case "biggest_drop": {
      const { kind, value, itemId, itemName } = moment;
      return {
        kind,
        member,
        item: { id: itemId, name: itemName ?? null },
        value,
      };
    }
    case "rarest_drop":
      return {
        kind: moment.kind,
        member,
        item: collectionLogItem(moment.itemId),
        oneIn: moment.value,
      };
    case "new_pet":
      return {
        kind: moment.kind,
        member,
        item: collectionLogItem(moment.itemId),
      };
    case "most_money":
      return {
        kind: moment.kind,
        member,
        totalValue: moment.value,
        drops: moment.drops.map(({ itemId, itemName, value }) => ({
          id: itemId,
          name: itemName ?? null,
          value,
        })),
      };
    case "most_log_slots":
      return {
        kind: moment.kind,
        member,
        items: moment.itemIds.map(collectionLogItem),
      };
  }
}

// --- Register routes ---
export const clansRouter = createV1App()
  // GET /clans/:name
  .openapi(getClanRoute, async (c) => {
    const { name } = c.req.valid("param");
    const { cursor: cursorStr, direction, limit } = c.req.valid("query");
    const db = drizzle(c.env.HYPERDRIVE);

    const cursor = decodeCursor(cursorStr);
    const fetchLimit = limit + 1;
    const clanCondition = eq(lower(accounts.clanName), name.toLowerCase());

    let cursorCondition: SQL | undefined;
    if (cursor && cursor.clanRank !== undefined && cursor.username) {
      const cursorUsername = cursor.username.toLowerCase();
      const cursorRank = parseInt(cursor.clanRank, 10);

      if (direction === "next") {
        cursorCondition = or(
          lt(accounts.clanRank, cursorRank),
          and(
            eq(accounts.clanRank, cursorRank),
            gt(lower(accounts.username), cursorUsername),
          ),
        );
      } else {
        cursorCondition = or(
          gt(accounts.clanRank, cursorRank),
          and(
            eq(accounts.clanRank, cursorRank),
            lt(lower(accounts.username), cursorUsername),
          ),
        );
      }
    }

    const whereCondition = cursorCondition
      ? and(clanCondition, cursorCondition)
      : clanCondition;

    const [fetchedMembers, totalResult, page] = await Promise.all([
      db
        .select({
          accountType: accounts.accountType,
          username: accounts.username,
          clanName: accounts.clanName,
          clanRank: accounts.clanRank,
          clanIcon: accounts.clanIcon,
          clanTitle: accounts.clanTitle,
        })
        .from(accounts)
        .where(whereCondition)
        .orderBy(
          direction === "prev"
            ? asc(accounts.clanRank)
            : desc(accounts.clanRank),
          direction === "prev"
            ? desc(lower(accounts.username))
            : asc(lower(accounts.username)),
        )
        .limit(fetchLimit),
      db
        .select({ count: count(accounts.username) })
        .from(accounts)
        .where(clanCondition),
      getClanPage(db, name),
    ]);

    const total = totalResult[0]?.count ?? 0;

    if (total === 0) {
      return c.json(
        { error: "Clan not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    let members = fetchedMembers;
    const hasMoreInDirection = members.length > limit;
    if (hasMoreInDirection) {
      members = members.slice(0, limit);
    }
    if (direction === "prev") {
      members = members.reverse();
    }

    const firstItem = members[0];
    const lastItem = members[members.length - 1];

    const hasPrev =
      direction === "next" ? cursor !== undefined : hasMoreInDirection;
    const hasMore =
      direction === "next" ? hasMoreInDirection : cursor !== undefined;

    const nextCursor =
      hasMore && lastItem
        ? encodeCursor({
            clanRank: String(lastItem.clanRank!),
            username: lastItem.username,
          })
        : null;

    const prevCursor =
      hasPrev && firstItem
        ? encodeCursor({
            clanRank: String(firstItem.clanRank!),
            username: firstItem.username,
          })
        : null;

    // Use the first member's clan name for the canonical name
    const clanName = members.find((m) => m.clanName)?.clanName ?? name;

    const formattedMembers = members
      .filter(
        (m) =>
          !!m.clanName &&
          m.clanRank !== null &&
          m.clanIcon !== null &&
          !!m.clanTitle,
      )
      .map((m) => ({
        username: m.username,
        accountType:
          AccountTypes.find((t) => t.id === m.accountType) ?? AccountTypes[0],
        clan: {
          rank: m.clanRank!,
          icon: m.clanIcon!,
          title: m.clanTitle!,
        },
      }));

    return c.json(
      {
        name: clanName,
        total,
        page: page && {
          logoUrl: clanImageUrl(c.req.url, page.logo),
          bannerUrl: clanImageUrl(c.req.url, page.banner),
          links: page.links,
        },
        members: formattedMembers,
        nextCursor,
        prevCursor,
        hasMore,
        hasPrev,
      },
      STATUS.OK,
      CACHE_HEADER,
    );
  })
  // GET /clans/:name/highlights
  .openapi(getClanHighlightsRoute, async (c) => {
    const { name } = c.req.valid("param");
    const db = drizzle(c.env.HYPERDRIVE);

    // Also keeps made-up names from filling the highlights' KV cache.
    const member = await db.query.accounts.findFirst({
      where: eq(lower(accounts.clanName), name.toLowerCase()),
      columns: { username: true },
    });
    if (!member) {
      return c.json(
        { error: "Clan not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    const { moments } = await getClanMoments({
      db,
      kv: c.env.KV,
      clanName: name,
      waitUntil: (promise) => c.executionCtx.waitUntil(promise),
    });

    return c.json(
      { data: moments.map(formatHighlight) },
      STATUS.OK,
      CACHE_HEADER,
    );
  })
  // GET /clans/:name/activities
  .openapi(getClanActivitiesRoute, async (c) => {
    const { name } = c.req.valid("param");
    const {
      cursor: cursorStr,
      direction,
      limit,
      activityTypes,
      from,
      to,
    } = c.req.valid("query");
    const db = drizzle(c.env.HYPERDRIVE);

    // Verify clan exists
    const clanExists = await db
      .select({ count: count(accounts.username) })
      .from(accounts)
      .where(eq(lower(accounts.clanName), name.toLowerCase()));

    if ((clanExists[0]?.count ?? 0) === 0) {
      return c.json(
        { error: "Clan not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    const cursor = decodeCursor(cursorStr);
    const fetchLimit = limit + 1;

    const conditions: SQL[] = [
      eq(clanActivities.clanName, name.toLowerCase()),
      isNotBanned,
    ];

    if (activityTypes && activityTypes.length > 0) {
      conditions.push(inArray(clanActivities.activityType, activityTypes));
    }

    if (from) {
      conditions.push(gte(clanActivities.createdAt, from.toISOString()));
    }

    if (to) {
      conditions.push(lte(clanActivities.createdAt, to.toISOString()));
    }

    let cursorCondition: SQL | undefined;
    if (cursor && cursor.createdAt && cursor.id) {
      if (direction === "next") {
        cursorCondition = sql`(${clanActivities.createdAt}, ${clanActivities.activityId}) < (${cursor.createdAt}, ${cursor.id})`;
      } else {
        cursorCondition = sql`(${clanActivities.createdAt}, ${clanActivities.activityId}) > (${cursor.createdAt}, ${cursor.id})`;
      }
    }

    if (cursorCondition) {
      conditions.push(cursorCondition);
    }

    const whereCondition = and(...conditions);

    let rows = await db
      .select({
        activityId: clanActivities.activityId,
        clanActivityCreatedAt: clanActivities.createdAt,
        type: activities.type,
        data: activities.data,
        createdAt: activities.createdAt,
        username: accounts.username,
        accountType: accounts.accountType,
      })
      .from(clanActivities)
      .innerJoin(activities, eq(clanActivities.activityId, activities.id))
      .innerJoin(accounts, eq(activities.accountId, accounts.id))
      .where(whereCondition)
      .orderBy(
        direction === "prev"
          ? asc(clanActivities.createdAt)
          : desc(clanActivities.createdAt),
        direction === "prev"
          ? asc(clanActivities.activityId)
          : desc(clanActivities.activityId),
      )
      .limit(fetchLimit);

    const hasMoreInDirection = rows.length > limit;
    if (hasMoreInDirection) {
      rows = rows.slice(0, limit);
    }

    if (direction === "prev") {
      rows = rows.reverse();
    }

    const firstItem = rows[0];
    const lastItem = rows[rows.length - 1];

    const hasPrev =
      direction === "next" ? cursor !== undefined : hasMoreInDirection;
    const hasMore =
      direction === "next" ? hasMoreInDirection : cursor !== undefined;

    // Cursors must encode clan_activities.created_at (what the keyset
    // predicate compares against), not activities.created_at — the two
    // timestamps are set independently and can differ.
    const nextCursor =
      hasMore && lastItem
        ? encodeCursor({
            createdAt: lastItem.clanActivityCreatedAt,
            id: lastItem.activityId,
          })
        : null;

    const prevCursor =
      hasPrev && firstItem
        ? encodeCursor({
            createdAt: firstItem.clanActivityCreatedAt,
            id: firstItem.activityId,
          })
        : null;

    const formattedActivities = rows.map((row) => {
      const event = { type: row.type, data: row.data } as ActivityEvent;
      return {
        type: row.type,
        data: row.data,
        enriched: enrichActivity(event),
        createdAt: row.createdAt,
        account: {
          username: row.username,
          accountType:
            AccountTypes.find((t) => t.id === row.accountType) ??
            AccountTypes[0],
        },
      } as ClanActivity;
    });

    return c.json(
      {
        activities: formattedActivities,
        nextCursor,
        prevCursor,
        hasMore,
        hasPrev,
      },
      STATUS.OK,
      CACHE_HEADER,
    );
  });
