import {
  DateTime,
  Effect,
  Schema,
  SchemaGetter,
  SchemaTransformation,
} from "effect";

import { ActivityType } from "@runeprofile/domain/activity";

export const Direction = Schema.Literals(["next", "prev"]);
export type Direction = typeof Direction.Type;

/** The public API has always read " 5" and "5." as 5, Effect refuses them. */
export const WholeNumberParam = Schema.String.pipe(
  Schema.decodeTo(Schema.Int, SchemaTransformation.numberFromString),
);

/** Which page to ask for. The cursor comes from the page before or after. */
export const cursorQuery = {
  cursor: Schema.optionalKey(Schema.String),
  direction: Direction.pipe(
    Schema.withDecodingDefaultTypeKey(Effect.succeed("next" as const)),
  ),
};

/** The same, for who picks how long a page is. */
export const pageQuery = (limit: {
  readonly max: number;
  readonly default: number;
}) => ({
  ...cursorQuery,
  limit: WholeNumberParam.check(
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

/** Postgres can't have a zero byte in a text. */
export const isStorable = Schema.isPattern(/^[^\0]*$/);

/** Postgres reads a year of four digits, and there is no year 0. */
export const Time = Schema.DateTimeUtcFromString.check(
  Schema.makeFilter((time) => {
    const year = DateTime.toPartsUtc(time).year;
    return (year >= 1 && year <= 9999) || "Expected a year from 1 to 9999";
  }),
);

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
