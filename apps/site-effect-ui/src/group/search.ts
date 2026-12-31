import { Schema } from "effect";

export const groupSearch = {
  /** Of the collection log. */
  page: Schema.optional(Schema.String),
  activityPage: Schema.optional(Schema.Finite.check(Schema.isGreaterThan(0))),
};
