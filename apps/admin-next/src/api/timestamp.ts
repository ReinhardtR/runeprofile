import { Schema } from "effect";

/** As Postgres writes it, in UTC: `2026-01-15 12:00:00.123456`. */
export const Timestamp = Schema.String.pipe(Schema.brand("Timestamp"));
export type Timestamp = typeof Timestamp.Type;

export const toMinute = (timestamp: string): string =>
  timestamp.slice(0, 16).replace("T", " ");

export const toSecond = (timestamp: string): string =>
  timestamp.slice(0, 19).replace("T", " ");
