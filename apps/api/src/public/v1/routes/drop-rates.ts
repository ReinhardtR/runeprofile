import { createRoute, z } from "@hono/zod-openapi";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  getItemDropRates,
} from "@runeprofile/runescape";

import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import {
  DropRatesResponseSchema,
  ItemDropRatesSchema,
} from "../schemas/drop-rates";
import {
  BadRequestResponse,
  ErrorSchema,
  InternalErrorResponse,
  RateLimitResponse,
} from "../schemas/shared";

// The same for everyone, and only changes when we release new game data.
const DROP_RATES_CACHE_HEADER = { "Cache-Control": "public, max-age=3600" };

const getDropRatesRoute = createRoute({
  method: "get",
  path: "/drop-rates",
  tags: ["Game data"],
  summary: "Drop rates",
  description:
    "Returns where collection log items drop and how often, based on the OSRS Wiki. Items without known rates are left out. This is the same for every player and cached for an hour.",
  responses: {
    200: {
      content: { "application/json": { schema: DropRatesResponseSchema } },
      description: "Drop rates of all items",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const getItemDropRatesRoute = createRoute({
  method: "get",
  path: "/drop-rates/{itemId}",
  tags: ["Game data"],
  summary: "Drop rates of one item",
  description: "Returns where one collection log item drops and how often.",
  request: {
    params: z.object({
      itemId: z.coerce
        .number()
        .int()
        .openapi({
          param: { name: "itemId", in: "path" },
          example: 12922,
          description: "Collection log item ID",
        }),
    }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: ItemDropRatesSchema } },
      description: "Drop rates of the item",
    },
    400: BadRequestResponse,
    404: {
      content: { "application/json": { schema: ErrorSchema } },
      description: "No known drop rates for this item",
    },
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

function formatItem(itemId: number) {
  const rates = getItemDropRates(itemId);
  if (!rates) return null;
  return {
    itemId,
    itemName: COLLECTION_LOG_ITEMS[itemId] ?? "Unknown",
    sources: rates.sources.map(({ killCount: _, ...source }) => source),
    moreSources: rates.more ?? 0,
  };
}

export const dropRatesRouter = createV1App()
  .openapi(getDropRatesRoute, (c) =>
    c.json(
      {
        data: COLLECTION_LOG_ITEM_IDS.flatMap((id) => formatItem(id) ?? []),
      },
      STATUS.OK,
      DROP_RATES_CACHE_HEADER,
    ),
  )
  .openapi(getItemDropRatesRoute, (c) => {
    const item = formatItem(c.req.valid("param").itemId);
    if (!item) {
      return c.json(
        { error: "Drop rates not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      );
    }
    return c.json(item, STATUS.OK, DROP_RATES_CACHE_HEADER);
  });
