import { createRoute, z } from "@hono/zod-openapi";
import { SQL, and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";

import { accounts, activities, lower } from "@runeprofile/db";
import { drizzle } from "@runeprofile/db";
import {
  AccountTypes,
  type ActivityEvent,
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
} from "@runeprofile/runescape";

import { RuneProfileAccountNotFoundError } from "~/lib/errors";
import { decodeCursor, encodeCursor } from "~/lib/helpers";
import { getGroup } from "~/lib/profiles/get-group";
import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import {
  GroupActivitiesResponseSchema,
  type GroupActivity,
} from "../schemas/activities";
import {
  GroupCollectionLogResponseSchema,
  GroupResponseSchema,
} from "../schemas/groups";
import {
  ActivitiesLimitQuery,
  ActivityTypesQuery,
  BadRequestResponse,
  CursorQuery,
  DirectionQuery,
  ErrorSchema,
  FromQuery,
  GroupNameParam,
  InternalErrorResponse,
  RateLimitResponse,
  ToQuery,
} from "../schemas/shared";
import { CACHE_HEADER, enrichActivity } from "../shared";

const GROUP_NOT_FOUND = { error: "Group not found", code: "NOT_FOUND" };

const GroupNotFoundResponse = {
  content: { "application/json": { schema: ErrorSchema } },
  description: "Group not found",
} as const;

const getGroupRoute = createRoute({
  method: "get",
  path: "/groups/{name}",
  tags: ["Groups"],
  summary: "Information",
  description: "Returns a Group Ironman group and its tracked members.",
  request: { params: z.object({ name: GroupNameParam }) },
  responses: {
    200: {
      content: { "application/json": { schema: GroupResponseSchema } },
      description: "Group information",
    },
    400: BadRequestResponse,
    404: GroupNotFoundResponse,
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const getGroupCollectionLogRoute = createRoute({
  method: "get",
  path: "/groups/{name}/collection-log",
  tags: ["Groups"],
  summary: "Collection log",
  description:
    "Returns the collection log items the group obtained together, and who obtained them.",
  request: { params: z.object({ name: GroupNameParam }) },
  responses: {
    200: {
      content: {
        "application/json": { schema: GroupCollectionLogResponseSchema },
      },
      description: "Group collection log",
    },
    400: BadRequestResponse,
    404: GroupNotFoundResponse,
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const getGroupActivitiesRoute = createRoute({
  method: "get",
  path: "/groups/{name}/activities",
  tags: ["Groups"],
  summary: "Activity feed",
  description: "Returns a paginated feed of the group's recent activities.",
  request: {
    params: z.object({ name: GroupNameParam }),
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
      content: {
        "application/json": { schema: GroupActivitiesResponseSchema },
      },
      description: "Group activity feed",
    },
    400: BadRequestResponse,
    404: GroupNotFoundResponse,
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

async function findGroup(db: ReturnType<typeof drizzle>, name: string) {
  try {
    return await getGroup(db, name);
  } catch (error) {
    if (error === RuneProfileAccountNotFoundError) return null;
    throw error;
  }
}

export const groupsRouter = createV1App()
  .openapi(getGroupRoute, async (c) => {
    const { name } = c.req.valid("param");
    const group = await findGroup(drizzle(c.env.HYPERDRIVE), name);
    if (!group) return c.json(GROUP_NOT_FOUND, STATUS.NOT_FOUND);

    // Picked by hand: the website's group also holds supporter perks.
    const members = group.members.map((member) => {
      const obtained = new Set(
        member.items.filter((i) => i.quantity > 0).map((i) => i.id),
      );
      return {
        username: member.username,
        accountType: member.accountType,
        clan: member.clan,
        collectionLog: {
          obtained: COLLECTION_LOG_ITEM_IDS.filter((id) => obtained.has(id))
            .length,
          total: COLLECTION_LOG_ITEM_IDS.length,
        },
        createdAt: member.createdAt,
        updatedAt: member.updatedAt,
      };
    });

    return c.json({ name: group.groupName, members }, STATUS.OK, CACHE_HEADER);
  })
  .openapi(getGroupCollectionLogRoute, async (c) => {
    const { name } = c.req.valid("param");
    const group = await findGroup(drizzle(c.env.HYPERDRIVE), name);
    if (!group) return c.json(GROUP_NOT_FOUND, STATUS.NOT_FOUND);

    const owners = new Map<number, { username: string; quantity: number }[]>();
    for (const { username, items } of group.members) {
      for (const { id, quantity } of items) {
        if (quantity <= 0) continue;
        const list = owners.get(id);
        if (list) list.push({ username, quantity });
        else owners.set(id, [{ username, quantity }]);
      }
    }

    const items = COLLECTION_LOG_ITEM_IDS.flatMap((id) => {
      const members = owners.get(id);
      if (!members) return [];
      return [
        {
          id,
          name: COLLECTION_LOG_ITEMS[id] ?? "Unknown",
          quantity: members.reduce((sum, m) => sum + m.quantity, 0),
          members,
        },
      ];
    });

    return c.json(
      { obtained: items.length, total: COLLECTION_LOG_ITEM_IDS.length, items },
      STATUS.OK,
      CACHE_HEADER,
    );
  })
  .openapi(getGroupActivitiesRoute, async (c) => {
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
    const cursor = decodeCursor(cursorStr);
    const isNext = direction === "next";

    const members = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(lower(accounts.groupName), name.toLowerCase()));
    if (members.length === 0) {
      return c.json(GROUP_NOT_FOUND, STATUS.NOT_FOUND);
    }

    const conditions: SQL[] = [eq(activities.accountId, accounts.id)];
    if (activityTypes) {
      conditions.push(inArray(activities.type, activityTypes));
    }
    if (from) conditions.push(gte(activities.createdAt, from.toISOString()));
    if (to) conditions.push(lte(activities.createdAt, to.toISOString()));
    if (cursor?.createdAt && cursor.id) {
      const position = sql`(${activities.createdAt}, ${activities.id})`;
      const start = sql`(${cursor.createdAt}, ${cursor.id})`;
      conditions.push(
        isNext ? sql`${position} < ${start}` : sql`${position} > ${start}`,
      );
    }

    // One ordered index scan per member, merged: see getGroupActivities.
    const order = isNext ? desc : asc;
    const recent = db
      .select({
        id: activities.id,
        type: activities.type,
        data: activities.data,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .where(and(...conditions))
      .orderBy(order(activities.createdAt), order(activities.id))
      .limit(limit + 1)
      .as("recent");

    const found = await db
      .select({
        id: recent.id,
        type: recent.type,
        data: recent.data,
        createdAt: recent.createdAt,
        username: accounts.username,
        accountType: accounts.accountType,
      })
      .from(accounts)
      .crossJoinLateral(recent)
      .where(
        inArray(
          accounts.id,
          members.map((member) => member.id),
        ),
      )
      .orderBy(order(recent.createdAt), order(recent.id))
      .limit(limit + 1);

    // The extra row only tells whether there is more in this direction.
    const hasMoreInDirection = found.length > limit;
    const rows = found.slice(0, limit);
    if (!isNext) rows.reverse();

    const hasPrev = isNext ? cursor !== undefined : hasMoreInDirection;
    const hasMore = isNext ? hasMoreInDirection : cursor !== undefined;
    const cursorAt = (row: (typeof rows)[number] | undefined) =>
      row ? encodeCursor({ createdAt: row.createdAt, id: row.id }) : null;

    return c.json(
      {
        activities: rows.map(
          (row) =>
            ({
              type: row.type,
              data: row.data,
              enriched: enrichActivity(row as ActivityEvent),
              createdAt: row.createdAt,
              account: {
                username: row.username,
                accountType:
                  AccountTypes.find((t) => t.id === row.accountType) ??
                  AccountTypes[0],
              },
            }) as GroupActivity,
        ),
        nextCursor: hasMore ? cursorAt(rows.at(-1)) : null,
        prevCursor: hasPrev ? cursorAt(rows[0]) : null,
        hasMore,
        hasPrev,
      },
      STATUS.OK,
      CACHE_HEADER,
    );
  });
