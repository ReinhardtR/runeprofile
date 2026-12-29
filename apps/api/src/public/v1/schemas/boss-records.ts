import { z } from "@hono/zod-openapi";

const PageName = z.string().openapi({
  description: "Collection log page the record belongs to",
  example: "Chambers of Xeric",
});

const Seconds = z.number().openapi({ description: "Time in seconds" });

export const PersonalBestSchema = z
  .object({
    page: PageName,
    label: z.string().openapi({ description: "What the time is for" }),
    seconds: Seconds,
    extra: z.boolean().openapi({
      description: "Whether the in-game collection log page lacks this time",
    }),
  })
  .openapi("PersonalBest");

export const PersonalBestTableSchema = z
  .object({
    page: PageName,
    columns: z.array(z.string()).openapi({
      description:
        "Column names, such as the raid's modes. A lone empty name means the table needs no header.",
    }),
    rows: z.array(
      z.object({
        label: z
          .string()
          .openapi({ description: "Row name, such as the team size" }),
        seconds: z.array(z.number().nullable()).openapi({
          description: "Time in seconds per column, null when unknown",
        }),
      }),
    ),
  })
  .openapi("PersonalBestTable");

export const PersonalBestsResponseSchema = z
  .object({
    data: z.array(PersonalBestSchema),
    tables: z.array(PersonalBestTableSchema).openapi({
      description: "Breakdowns of a page's times, for example by team size",
    }),
  })
  .openapi("PersonalBestsResponse");

export const KillCountSchema = z
  .object({
    page: PageName,
    label: z.string().openapi({
      description: "What is counted",
      example: "Rumours Completed",
    }),
    count: z.number(),
  })
  .openapi("KillCount");

export const KillCountsResponseSchema = z
  .object({ data: z.array(KillCountSchema) })
  .openapi("KillCountsResponse");
