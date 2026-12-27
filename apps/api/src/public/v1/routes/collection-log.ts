import { createRoute, z } from "@hono/zod-openapi";
import { and, eq, inArray } from "drizzle-orm";

import { accounts, items, lower } from "@runeprofile/db";
import { drizzle } from "@runeprofile/db";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape";

import { getBossRecords } from "~/lib/boss-records/boss-records";
import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import { collectionLogFormatter } from "../format-collection-log";
import {
  CollectionLogPageResponseSchema,
  CollectionLogResponseSchema,
  CollectionLogTabResponseSchema,
} from "../schemas/collection-log";
import {
  BadRequestResponse,
  ErrorSchema,
  InternalErrorResponse,
  RateLimitResponse,
  UsernameParam,
} from "../schemas/shared";
import { CACHE_HEADER } from "../shared";

const TabParam = z
  .string()
  .min(1)
  .openapi({
    param: { name: "tab", in: "path" },
    example: "Bosses",
    description:
      "The collection log tab name (e.g. Bosses, Raids, Clues, Minigames, Other)",
  });

const PageParam = z
  .string()
  .min(1)
  .openapi({
    param: { name: "page", in: "path" },
    example: "Abyssal Sire",
    description:
      "The collection log page name within a tab (e.g. Abyssal Sire, Barrows Chests)",
  });

const getCollectionLogRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/collection-log",
  tags: ["Accounts"],
  summary: "Collection log",
  description: "Returns the full collection log organized by tabs and pages.",
  request: {
    params: z.object({ username: UsernameParam }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: CollectionLogResponseSchema } },
      description: "Collection log data",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Account not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

export const collectionLogRouter = createV1App().openapi(
  getCollectionLogRoute,
  async (c) => {
    const { username } = c.req.valid("param");
    const db = drizzle(c.env.HYPERDRIVE);

    const log = await fetchCollectionLog(db, username);
    if (!log) {
      return c.json(
        { error: "Account not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    return c.json(log.formatAll(), STATUS.OK, CACHE_HEADER);
  },
);

// --- Get a specific tab ---

const getCollectionLogTabRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/collection-log/{tab}",
  tags: ["Accounts"],
  summary: "Collection log tab",
  description: "Returns a single collection log tab and its pages.",
  request: {
    params: z.object({ username: UsernameParam, tab: TabParam }),
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: CollectionLogTabResponseSchema },
      },
      description: "Collection log tab data",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Account or tab not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

// --- Get a specific page ---

const getCollectionLogPageRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/collection-log/{tab}/{page}",
  tags: ["Accounts"],
  summary: "Collection log page",
  description: "Returns a single collection log page.",
  request: {
    params: z.object({
      username: UsernameParam,
      tab: TabParam,
      page: PageParam,
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": { schema: CollectionLogPageResponseSchema },
      },
      description: "Collection log page data",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "Account, tab, or page not found",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

async function fetchCollectionLog(
  db: ReturnType<typeof drizzle>,
  username: string,
  itemIds?: number[],
) {
  const account = await db.query.accounts.findFirst({
    where: eq(lower(accounts.username), username.toLowerCase()),
    columns: { id: true },
  });
  if (!account) return null;

  const where =
    itemIds && itemIds.length > 0
      ? and(eq(items.accountId, account.id), inArray(items.id, itemIds))
      : eq(items.accountId, account.id);

  const [itemRows, records] = await Promise.all([
    db.query.items.findMany({ where, columns: { id: true, quantity: true } }),
    getBossRecords(db, account.id),
  ]);
  return collectionLogFormatter(itemRows, records);
}

export const collectionLogTabRouter = createV1App().openapi(
  getCollectionLogTabRoute,
  async (c) => {
    const { username, tab: tabName } = c.req.valid("param");
    const db = drizzle(c.env.HYPERDRIVE);

    const tab = COLLECTION_LOG_TABS.find(
      (t) => t.name.toLowerCase() === tabName.toLowerCase(),
    );
    if (!tab) {
      return c.json(
        { error: "Tab not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    const tabItemIds = tab.pages.flatMap((p) => p.items);
    const log = await fetchCollectionLog(db, username, tabItemIds);
    if (!log) {
      return c.json(
        { error: "Account not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    return c.json(log.formatTab(tab), STATUS.OK, CACHE_HEADER);
  },
);

export const collectionLogPageRouter = createV1App().openapi(
  getCollectionLogPageRoute,
  async (c) => {
    const { username, tab: tabName, page: pageName } = c.req.valid("param");
    const db = drizzle(c.env.HYPERDRIVE);

    const tab = COLLECTION_LOG_TABS.find(
      (t) => t.name.toLowerCase() === tabName.toLowerCase(),
    );
    if (!tab) {
      return c.json(
        { error: "Tab not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    const page = tab.pages.find(
      (p) => p.name.toLowerCase() === pageName.toLowerCase(),
    );
    if (!page) {
      return c.json(
        { error: "Page not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    const log = await fetchCollectionLog(db, username, page.items);
    if (!log) {
      return c.json(
        { error: "Account not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }

    return c.json(log.formatPage(page), STATUS.OK, CACHE_HEADER);
  },
);
