import { ErrorHandler, Hono } from "hono";

import { RuneProfileError } from "~/lib/errors";
import { STATUS } from "~/lib/status";

export const newRouter = () => new Hono<{ Bindings: Env }>();

/**
 * Escape LIKE/ILIKE metacharacters in user input so a search term is matched
 * literally. Without this, a term containing % or _ turns an indexed prefix
 * scan into a full-table scan (and _ appears in real RSNs).
 */
export const escapeLikePattern = (term: string) =>
  term.replace(/[\\%_]/g, (ch) => `\\${ch}`);

export const errorHandler: ErrorHandler = (err, c) => {
  // Log the stack, not just the message — Workers Logs' console.error(err)
  // renders only the first line otherwise.
  console.error(err instanceof Error ? (err.stack ?? String(err)) : err);
  if (err instanceof RuneProfileError) {
    return c.json({ code: err.code, message: err.message }, err.status);
  }
  return c.json(
    { code: "UnexpectedError", message: "Something unexpected went wrong." },
    STATUS.INTERNAL_SERVER_ERROR,
  );
};

export type PaginationParams = {
  page?: number;
  pageSize?: number;
};

export const getPaginationValues = (params?: PaginationParams) => {
  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.max(1, params?.pageSize || 10);
  const offset = (page - 1) * pageSize;

  return { page, pageSize, offset };
};

export type CursorFields = Record<string, string>;

export function encodeCursor(fields: CursorFields): string {
  const entries = Object.entries(fields)
    .map(([key, value]) => {
      const shortKey = cursorKeyMap[key] ?? key;
      return `${shortKey}-${encodeCursorValue(key, value)}`;
    })
    .join("_");

  return entries;
}

export function decodeCursor(
  cursor: string | undefined,
): CursorFields | undefined {
  if (!cursor) return undefined;
  try {
    return decodeCursorPayload(cursor);
  } catch {
    throw new InvalidCursorError();
  }
}

export class InvalidCursorError extends Error {
  constructor() {
    super("Invalid cursor");
    this.name = "InvalidCursorError";
  }
}

const cursorKeyMap: Record<string, string> = {
  clanRank: "r",
  username: "u",
  createdAt: "t",
  id: "i",
};

const cursorKeyMapReverse: Record<string, string> = Object.fromEntries(
  Object.entries(cursorKeyMap).map(([key, shortKey]) => [shortKey, key]),
);

/** Below this it's milliseconds: 1973 in microseconds, 5138 in milliseconds. */
const MIN_EPOCH_MICROS = 1e14;

/**
 * Microseconds since the epoch of a database timestamp, which is in UTC. A
 * Date only holds milliseconds, and a cursor rounded down to those skips the
 * rows between it and the row it was made from.
 */
function toEpochMicros(timestamp: string) {
  const [, seconds, fraction = ""] =
    /^(.*?)(?:\.(\d+))?Z?$/.exec(timestamp.replace(" ", "T")) ?? [];
  return (
    Date.parse(`${seconds}Z`) * 1000 +
    Number(fraction.slice(0, 6).padEnd(6, "0"))
  );
}

function encodeCursorValue(key: string, value: string) {
  if (key === "id") {
    return uuidToBase62(value);
  }

  // A name can hold the "_" that separates the fields.
  if (key === "username") {
    return encodeURIComponent(value).replace(/_/g, "%5F");
  }

  if (key === "clanRank") {
    const parsed = Number.parseInt(value, 10);
    return Number.isNaN(parsed) ? value : parsed.toString(36);
  }

  if (key === "createdAt") {
    const micros = toEpochMicros(value);
    return Number.isNaN(micros) ? value : micros.toString(36);
  }

  return value;
}

function decodeCursorValue(key: string, value: string) {
  if (key === "id") {
    return base62ToUuid(value);
  }

  if (key === "username") {
    return decodeURIComponent(value);
  }

  if (key === "clanRank") {
    const parsed = Number.parseInt(value, 36);
    return Number.isNaN(parsed) ? value : String(parsed);
  }

  if (key === "createdAt") {
    const epoch = Number.parseInt(value, 36);
    if (!Number.isNaN(epoch)) {
      // Cursors handed out before they held microseconds.
      if (epoch < MIN_EPOCH_MICROS) return new Date(epoch).toISOString();
      const iso = new Date(Math.floor(epoch / 1000)).toISOString();
      return iso.replace("Z", `${String(epoch % 1000).padStart(3, "0")}Z`);
    }
  }

  return value;
}

function decodeCursorPayload(payload: string): CursorFields | undefined {
  if (!payload) return undefined;
  // Fields are separated by "_", key-value by "-" (split on first "-" only)
  const entries = payload.split("_");
  const fields: CursorFields = {};

  for (const entry of entries) {
    if (!entry) continue;
    const dashIdx = entry.indexOf("-");
    if (dashIdx === -1) continue;
    const rawKey = entry.slice(0, dashIdx);
    const rawValue = entry.slice(dashIdx + 1);
    if (!rawKey) continue;

    const key = cursorKeyMapReverse[rawKey] ?? rawKey;
    fields[key] = decodeCursorValue(key, rawValue);
  }

  return Object.keys(fields).length > 0 ? fields : undefined;
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function uuidToBase62(uuid: string): string {
  const hex = uuid.replace(/-/g, "");
  let num = BigInt("0x" + hex);
  let result = "";
  while (num > 0n) {
    result = BASE62[Number(num % 62n)] + result;
    num = num / 62n;
  }
  return result.padStart(22, "0");
}

function base62ToUuid(b62: string): string {
  let num = 0n;
  for (const c of b62) {
    const idx = BASE62.indexOf(c);
    if (idx === -1) throw new Error("Invalid base62 character");
    num = num * 62n + BigInt(idx);
  }
  const hex = num.toString(16).padStart(32, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export type CursorPaginationParams = {
  cursor?: string;
  direction?: "next" | "prev";
  limit?: number;
};

export const getCursorPaginationValues = (params?: CursorPaginationParams) => {
  const limit = Math.max(1, Math.min(100, params?.limit || 10));
  const direction = params?.direction || "next";
  const cursor = params?.cursor ? decodeCursor(params.cursor) : undefined;

  return { cursor, direction, limit };
};
