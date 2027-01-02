import { Option, Schema, SchemaGetter } from "effect";

import { pageQuery } from "@runeprofile/contract/paging";

/**
 * Cursors from before Effect. Apps can have kept one for long, to ask what's new
 * since then, so the public API still reads them.
 */
const ACTIVITY = /^t-([\da-z]+)_i-([\da-zA-Z]+)$/;
const MEMBER = /^r-(-?[\da-z]+)_u-([^_]+)$/;

/** The oldest ones have milliseconds. In microseconds this is in 1973. */
const MIN_MICROS = 1e14;

const toMicros = (time: string) => {
  const epoch = Number.parseInt(time, 36);
  return epoch < MIN_MICROS ? epoch * 1000 : epoch;
};

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const toUuid = (digits: string) => {
  const value = digits
    .split("")
    .reduce((sum, digit) => sum * 62n + BigInt(DIGITS.indexOf(digit)), 0n);
  return value
    .toString(16)
    .padStart(32, "0")
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
};

const encode = Schema.encodeSync(Schema.StringFromBase64Url);
const cursorOf = (place: object) => encode(JSON.stringify(place));

const decodeName = Schema.decodeOption(Schema.StringFromUriComponent);

/** The cursor that we give out now for the same place. */
const toCurrent = (cursor: string) => {
  const [, time, id] = ACTIVITY.exec(cursor) ?? [];
  if (time && id) return cursorOf({ at: toMicros(time), id: toUuid(id) });

  const [, rank, name] = MEMBER.exec(cursor) ?? [];
  if (rank && name) {
    return Option.match(decodeName(name), {
      onNone: () => cursor,
      onSome: (username) =>
        cursorOf({ rank: Number.parseInt(rank, 36), username }),
    });
  }
  return cursor;
};

export const publicPageQuery = (limit: Parameters<typeof pageQuery>[0]) => ({
  ...pageQuery(limit),
  cursor: Schema.optionalKey(
    Schema.String.pipe(
      Schema.decode({
        decode: SchemaGetter.transform(toCurrent),
        encode: SchemaGetter.passthrough(),
      }),
    ),
  ),
});
