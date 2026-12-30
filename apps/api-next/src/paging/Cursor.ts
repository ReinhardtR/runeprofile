import { Schema, SchemaGetter } from "effect";

import { Timestamp } from "@runeprofile/database";

const Base36 = Schema.String.check(Schema.isPattern(/^-?[0-9a-z]+$/)).pipe(
  Schema.decodeTo(Schema.Int, {
    decode: SchemaGetter.transform((text: string) => Number.parseInt(text, 36)),
    encode: SchemaGetter.transform((value: number) => value.toString(36)),
  }),
);

const BASE_62 =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const toBase62 = (value: bigint): string =>
  value === 0n
    ? ""
    : `${toBase62(value / 62n)}${BASE_62.charAt(Number(value % 62n))}`;

const fromBase62 = (text: string) =>
  Array.from(text).reduce(
    (value, digit) => value * 62n + BigInt(BASE_62.indexOf(digit)),
    0n,
  );

/** A UUID in 22 characters instead of 36. */
const ShortUuid = Schema.String.check(
  Schema.isPattern(/^[0-9A-Za-z]{22}$/),
).pipe(
  Schema.decodeTo(Schema.String, {
    decode: SchemaGetter.transform((text: string) =>
      fromBase62(text)
        .toString(16)
        .padStart(32, "0")
        .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5"),
    ),
    encode: SchemaGetter.transform((uuid: string) =>
      toBase62(BigInt(`0x${uuid.replaceAll("-", "")}`)).padStart(22, "0"),
    ),
  }),
);

const Micros = Base36.pipe(
  Schema.decodeTo(Schema.toType(Timestamp.Timestamp), {
    decode: SchemaGetter.transform(Timestamp.fromEpochMicros),
    encode: SchemaGetter.transform(Timestamp.toEpochMicros),
  }),
);

/** `encodeURIComponent` leaves the "_" that separates our fields alone. */
const Name = Schema.String.pipe(
  Schema.decodeTo(Schema.StringFromUriComponent, {
    decode: SchemaGetter.passthrough(),
    encode: SchemaGetter.transform((text: string) =>
      text.replaceAll("_", "%5F"),
    ),
  }),
);

/** The place of a member in a clan. */
export const MemberCursor = Schema.TemplateLiteralParser([
  "r-",
  Base36,
  "_u-",
  Name,
]).pipe(
  Schema.decodeTo(
    Schema.Struct({ rank: Schema.Int, username: Schema.NonEmptyString }),
    {
      decode: SchemaGetter.transform(([, rank, , username]) => ({
        rank,
        username,
      })),
      encode: SchemaGetter.transform(
        ({ rank, username }) => ["r-", rank, "_u-", username] as const,
      ),
    },
  ),
);
export type MemberCursor = typeof MemberCursor.Type;

/** The place of an activity in a feed. */
export const ActivityCursor = Schema.TemplateLiteralParser([
  "t-",
  Micros,
  "_i-",
  ShortUuid,
]).pipe(
  Schema.decodeTo(
    Schema.Struct({
      at: Schema.toType(Timestamp.Timestamp),
      id: Schema.String,
    }),
    {
      decode: SchemaGetter.transform(([, at, , id]) => ({ at, id })),
      encode: SchemaGetter.transform(
        ({ at, id }) => ["t-", at, "_i-", id] as const,
      ),
    },
  ),
);
export type ActivityCursor = typeof ActivityCursor.Type;
