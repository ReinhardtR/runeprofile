import { z } from "@hono/zod-openapi";

import { ClanInfoSchema } from "./accounts";
import { AccountTypeSchema } from "./shared";

export const GroupResponseSchema = z
  .object({
    name: z.string(),
    members: z.array(
      z.object({
        username: z.string(),
        accountType: AccountTypeSchema,
        clan: ClanInfoSchema,
        collectionLog: z.object({
          obtained: z.number().openapi({
            description: "Number of unique collection log items obtained",
          }),
          total: z.number().openapi({
            description: "Total number of unique collection log items",
          }),
        }),
        createdAt: z.string().datetime(),
        updatedAt: z.string().datetime(),
      }),
    ),
  })
  .openapi("GroupResponse");

export const GroupCollectionLogResponseSchema = z
  .object({
    obtained: z.number().openapi({
      description: "Number of unique items the group obtained together",
    }),
    total: z.number().openapi({
      description: "Total number of unique collection log items",
    }),
    items: z
      .array(
        z.object({
          id: z.number(),
          name: z.string(),
          quantity: z
            .number()
            .openapi({ description: "How many the group obtained together" }),
          members: z.array(
            z.object({ username: z.string(), quantity: z.number() }),
          ),
        }),
      )
      .openapi({ description: "The items at least one member obtained" }),
  })
  .openapi("GroupCollectionLogResponse");
