import { z } from "@hono/zod-openapi";

export const ItemDropRatesSchema = z
  .object({
    itemId: z.number().openapi({ description: "Collection log item ID" }),
    itemName: z.string(),
    sources: z.array(
      z.object({
        name: z
          .string()
          .openapi({ description: "What drops it", example: "Zulrah" }),
        oneIn: z.number().openapi({
          description: "The chance per roll is 1 in this number; 1 is always",
        }),
        oneInMax: z.number().optional().openapi({
          description:
            "The worst rate, when the rate varies within the source (e.g. per wave)",
        }),
        rolls: z.number().optional().openapi({
          description:
            "Rolls per kill, when more than one. An average for clue caskets.",
        }),
        perUnique: z.boolean().optional().openapi({
          description:
            "Set when the rate only applies once the kill has given a unique",
        }),
      }),
    ),
    moreSources: z
      .number()
      .openapi({ description: "How many further sources aren't listed" }),
  })
  .openapi("ItemDropRates");

export const DropRatesResponseSchema = z
  .object({ data: z.array(ItemDropRatesSchema) })
  .openapi("DropRatesResponse");
