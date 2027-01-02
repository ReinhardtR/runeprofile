import { Schema, SchemaGetter } from "effect";

import { Timestamp } from "@runeprofile/database";

/** A `timestamp` column, as the milliseconds since 1970 that the rules use. */
export const Millis = Timestamp.Timestamp.pipe(
  Schema.decodeTo(Schema.Finite, {
    decode: SchemaGetter.transform(
      (timestamp: Timestamp.Timestamp) =>
        Timestamp.toDateTime(timestamp).epochMilliseconds,
    ),
    encode: SchemaGetter.transform((millis: number) =>
      Timestamp.fromEpochMicros(Math.round(millis) * 1_000),
    ),
  }),
);
