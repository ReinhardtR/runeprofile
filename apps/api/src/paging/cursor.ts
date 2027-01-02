import { Schema, SchemaGetter } from "effect";

import { isStorable } from "@runeprofile/contract/paging";
import { Timestamp } from "@runeprofile/database";

/** A place in a list, as a text for in a link. */
const cursor = <Place extends Schema.Constraint>(place: Place) =>
  Schema.StringFromBase64Url.pipe(
    Schema.decodeTo(Schema.fromJsonString(place)),
  );

/** Anyone can make up a cursor. A number is always a time that exists. */
const Micros = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)).pipe(
  Schema.decodeTo(Schema.toType(Timestamp.Timestamp), {
    decode: SchemaGetter.transform(Timestamp.fromEpochMicros),
    encode: SchemaGetter.transform(Timestamp.toEpochMicros),
  }),
);

/** The place of a member in a clan. */
export const MemberCursor = cursor(
  Schema.Struct({
    rank: Schema.Int.check(Schema.isInt32()),
    username: Schema.NonEmptyString.check(isStorable),
  }),
);
export type MemberCursor = typeof MemberCursor.Type;

/** The place of an activity in a feed. */
export const ActivityCursor = cursor(
  Schema.Struct({ at: Micros, id: Schema.String.check(Schema.isUUID()) }),
);
export type ActivityCursor = typeof ActivityCursor.Type;

/** The place of an ended competition of a clan. */
export const CompetitionCursor = cursor(
  Schema.Struct({
    /** In milliseconds, like the rest of a competition. */
    endsAt: Schema.Int.check(
      Schema.isBetween({ minimum: 0, maximum: 8.64e15 }),
    ),
    id: Schema.Int.check(Schema.isInt32()),
  }),
);
export type CompetitionCursor = typeof CompetitionCursor.Type;

/** The place of a player in a competition. */
export const RankingCursor = cursor(
  Schema.Struct({
    gained: Schema.NullOr(Schema.Int),
    username: Schema.NonEmptyString,
  }),
);
export type RankingCursor = typeof RankingCursor.Type;
