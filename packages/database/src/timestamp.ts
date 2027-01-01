import * as PgTypes from "@effect/sql-pg/PgTypes";
import { DateTime, Result, Schema } from "effect";

/**
 * A `timestamp` column as Postgres writes it, in UTC: `2026-01-15 12:00:00.123456`.
 * A `Date` would lose the microseconds, and with them the place in a sorted page.
 */
export const Timestamp = Schema.String.pipe(Schema.brand("Timestamp"));
export type Timestamp = typeof Timestamp.Type;

export const toDateTime = (timestamp: Timestamp): DateTime.Utc =>
  DateTime.makeUnsafe(`${timestamp.replace(" ", "T")}Z`);

/** For the browser: `2026-01-15T12:00:00.123Z`. */
export const toIso = (timestamp: Timestamp) =>
  DateTime.formatIso(toDateTime(timestamp));

const MICROS = 1_000_000;

/** Since 1970, like everything in Effect and JavaScript that counts time. */
export const fromEpochMicros = (micros: number): Timestamp => {
  const rest = ((micros % MICROS) + MICROS) % MICROS;
  const seconds = DateTime.formatIso(
    DateTime.makeUnsafe((micros - rest) / 1000),
  )
    .slice(0, 19)
    .replace("T", " ");
  if (rest === 0) return Timestamp.make(seconds);
  const fraction = String(rest).padStart(6, "0").replace(/0+$/, "");
  return Timestamp.make(`${seconds}.${fraction}`);
};

export const toEpochMicros = (timestamp: Timestamp): number => {
  const [seconds = "", fraction = ""] = timestamp.split(".");
  return (
    toDateTime(Timestamp.make(seconds)).epochMilliseconds * 1000 +
    Number(fraction.padEnd(6, "0"))
  );
};

/** Postgres counts from 2000. */
const POSTGRES_EPOCH = Date.UTC(2000, 0, 1) * 1000;

const codec: PgTypes.Codec<string> = {
  decode: (bytes) =>
    bytes.byteLength === 8
      ? Result.succeed(
          fromEpochMicros(
            POSTGRES_EPOCH +
              Number(
                new DataView(bytes.buffer, bytes.byteOffset, 8).getBigInt64(0),
              ),
          ),
        )
      : Result.fail(
          new PgTypes.CodecError({ message: "timestamp expects 8 bytes" }),
        ),
  // Strings go to Postgres as text, so it never gets here.
  encode: () =>
    Result.fail(
      new PgTypes.CodecError({ message: "Pass a timestamp as a string" }),
    ),
};

export const types = PgTypes.makeRegistry();
types.register(PgTypes.OID.timestamp, codec, {
  arrayOid: PgTypes.OID.timestampArray,
});
