import { createRoute, z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { accounts, lower } from "@runeprofile/db";
import { drizzle } from "@runeprofile/db";

import {
  resolveNonHiscoreKillCounts,
  resolvePersonalBestTables,
  resolvePersonalBests,
} from "~/lib/boss-records/boss-records";
import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import {
  KillCountsResponseSchema,
  PersonalBestsResponseSchema,
} from "../schemas/boss-records";
import {
  AccountNotFoundResponse,
  BadRequestResponse,
  InternalErrorResponse,
  RateLimitResponse,
  UsernameParam,
} from "../schemas/shared";
import { ACCOUNT_NOT_FOUND, CACHE_HEADER } from "../shared";

const getPersonalBestsRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/personal-bests",
  tags: ["Accounts"],
  summary: "Personal bests",
  description:
    "Returns the player's fastest times per collection log page. Only known times are included. Empty when the player's plugin hasn't reported any.",
  request: { params: z.object({ username: UsernameParam }) },
  responses: {
    200: {
      content: { "application/json": { schema: PersonalBestsResponseSchema } },
      description: "Account personal bests",
    },
    400: BadRequestResponse,
    404: AccountNotFoundResponse,
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const getKillCountsRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/kill-counts",
  tags: ["Accounts"],
  summary: "Kill counts not on the hiscores",
  description:
    "Returns the collection log counts that the official hiscores don't have, such as Hunter rumours. Use the hiscores for all others. Empty when the player's plugin hasn't reported any.",
  request: { params: z.object({ username: UsernameParam }) },
  responses: {
    200: {
      content: { "application/json": { schema: KillCountsResponseSchema } },
      description: "Account kill counts",
    },
    400: BadRequestResponse,
    404: AccountNotFoundResponse,
    429: RateLimitResponse,
    500: InternalErrorResponse,
  },
});

const findAccountRecords = (db: ReturnType<typeof drizzle>, username: string) =>
  db.query.accounts.findFirst({
    where: eq(lower(accounts.username), username.toLowerCase()),
    columns: { username: true },
    with: {
      bossRecords: { columns: { killCounts: true, personalBests: true } },
    },
  });

export const bossRecordsRouter = createV1App()
  .openapi(getPersonalBestsRoute, async (c) => {
    const { username } = c.req.valid("param");
    const account = await findAccountRecords(
      drizzle(c.env.HYPERDRIVE),
      username,
    );
    if (!account) return c.json(ACCOUNT_NOT_FOUND, STATUS.NOT_FOUND);

    return c.json(
      {
        data: resolvePersonalBests(account.bossRecords),
        tables: resolvePersonalBestTables(account.bossRecords),
      },
      STATUS.OK,
      CACHE_HEADER,
    );
  })
  .openapi(getKillCountsRoute, async (c) => {
    const { username } = c.req.valid("param");
    const account = await findAccountRecords(
      drizzle(c.env.HYPERDRIVE),
      username,
    );
    if (!account) return c.json(ACCOUNT_NOT_FOUND, STATUS.NOT_FOUND);

    return c.json(
      { data: resolveNonHiscoreKillCounts(account.bossRecords) },
      STATUS.OK,
      CACHE_HEADER,
    );
  });
