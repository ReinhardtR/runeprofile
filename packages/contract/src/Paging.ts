import { Effect, Schema, SchemaGetter } from "effect";

import { ActivityType } from "@runeprofile/domain/Activity";

export const Direction = Schema.Literals(["next", "prev"]);
export type Direction = typeof Direction.Type;

/** What to ask for a page. The cursor comes from the page before or after. */
export const pageQuery = (limit: {
  readonly max: number;
  readonly default: number;
}) => ({
  cursor: Schema.optionalKey(Schema.String),
  direction: Direction.pipe(
    Schema.withDecodingDefaultTypeKey(Effect.succeed("next" as const)),
  ),
  limit: Schema.Int.check(
    Schema.isBetween({ minimum: 1, maximum: limit.max }),
  ).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed(limit.default))),
});

/** What comes with a page of a list. */
export const pageFields = (of: string) => ({
  nextCursor: Schema.NullOr(Schema.String).annotate({
    description: "Cursor for the next page, null if no more results",
  }),
  prevCursor: Schema.NullOr(Schema.String).annotate({
    description: "Cursor for the previous page, null if at the start",
  }),
  hasMore: Schema.Boolean.annotate({
    description: `Whether more ${of} exist after this page`,
  }),
  hasPrev: Schema.Boolean.annotate({
    description: `Whether ${of} exist before this page`,
  }),
});

const isActivityType = Schema.is(ActivityType);

/** A comma separated list. Types that don't exist are left out. */
export const ActivityTypes = Schema.String.pipe(
  Schema.decodeTo(Schema.Array(ActivityType), {
    decode: SchemaGetter.transform((list: string) =>
      list.split(",").filter(isActivityType),
    ),
    encode: SchemaGetter.transform((types: ReadonlyArray<ActivityType>) =>
      types.join(","),
    ),
  }),
);
