import { Schema } from "effect";

export const groupSearch = {
  /** Of the collection log. */
  page: Schema.optional(Schema.String),
  /** The API has no more pages than this. */
  activityPage: Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  ),
};
