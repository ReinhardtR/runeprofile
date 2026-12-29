import { z } from "@hono/zod-openapi";

import { AccountTypeSchema } from "./shared";

export const ClanMemberSchema = z
  .object({
    username: z.string(),
    accountType: AccountTypeSchema,
    clan: z.object({
      rank: z
        .number()
        .openapi({ description: "Member's numeric rank within the clan" }),
      icon: z.number().openapi({ description: "Clan rank icon ID" }),
      title: z.string().openapi({ description: "Member's clan rank title" }),
    }),
  })
  .openapi("ClanMember");

export const ClanResponseSchema = z
  .object({
    name: z.string(),
    total: z
      .number()
      .openapi({ description: "Total number of tracked members in the clan" }),
    page: z
      .object({
        logoUrl: z.string().url().nullable(),
        bannerUrl: z.string().url().nullable(),
        links: z.object({
          discord: z.string().optional(),
          website: z.string().optional(),
          youtube: z.string().optional(),
          twitch: z.string().optional(),
        }),
      })
      .nullable()
      .openapi({
        description:
          "What the clan put on its page. Null when it has no approved page. Picture URLs change when the picture does.",
      }),
    members: z.array(ClanMemberSchema),
    nextCursor: z.string().nullable().openapi({
      description: "Cursor for the next page, null if no more results",
    }),
    prevCursor: z.string().nullable().openapi({
      description: "Cursor for the previous page, null if at the start",
    }),
    hasMore: z
      .boolean()
      .openapi({ description: "Whether more members exist after this page" }),
    hasPrev: z
      .boolean()
      .openapi({ description: "Whether members exist before this page" }),
  })
  .openapi("ClanResponse");

const HighlightItemSchema = z
  .object({ id: z.number(), name: z.string().nullable() })
  .openapi("ClanHighlightItem");

const highlight = { member: ClanMemberSchema };

export const ClanHighlightSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("biggest_drop"),
      ...highlight,
      item: HighlightItemSchema,
      value: z.number().openapi({ description: "Value in gold pieces" }),
    }),
    z.object({
      kind: z.literal("rarest_drop"),
      ...highlight,
      item: HighlightItemSchema,
      oneIn: z.number().openapi({
        description: "The drop chance was 1 in this number, at its best source",
      }),
    }),
    z.object({
      kind: z.literal("new_pet"),
      ...highlight,
      item: HighlightItemSchema,
    }),
    z.object({
      kind: z.literal("most_money"),
      ...highlight,
      totalValue: z.number().openapi({
        description: "Value of all their valuable drops in gold pieces",
      }),
      drops: z
        .array(HighlightItemSchema.extend({ value: z.number() }))
        .openapi({ description: "Highest value first" }),
    }),
    z.object({
      kind: z.literal("most_log_slots"),
      ...highlight,
      items: z.array(HighlightItemSchema).openapi({
        description: "The new collection log items, rarest first",
      }),
    }),
  ])
  .openapi("ClanHighlight");

export const ClanHighlightsResponseSchema = z
  .object({ data: z.array(ClanHighlightSchema) })
  .openapi("ClanHighlightsResponse");
