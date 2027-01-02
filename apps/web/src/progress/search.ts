import { Schema } from "effect";

/** What is left out is the default: XP, over 30 days. */
export const progressSearch = {
  view: Schema.optional(Schema.Literals(["kills", "log"])),
  period: Schema.optional(Schema.Literals(["week", "year", "all"])),
  /** The skill, boss or part of the log in the graph. */
  show: Schema.optional(Schema.String),
};

const ProgressSearch = Schema.Struct(progressSearch);
export type ProgressSearch = typeof ProgressSearch.Type;
