import { z } from "zod";

export const progressSearchSchema = z.object({
  view: z.enum(["kills", "log"]).optional().catch(undefined),
  period: z.enum(["week", "year", "all"]).optional().catch(undefined),
  /** The skill, boss or part of the log in the graph. */
  show: z.string().optional().catch(undefined),
});

/** What is left out is the default: XP, over 30 days. */
export type ProgressSearch = z.infer<typeof progressSearchSchema>;
export type ProgressView = "xp" | NonNullable<ProgressSearch["view"]>;
