import { ID, NOW, sha } from "./seed.ts";

const MAX_LINE = 100;
/** Longer lists and texts are cut off, with a hash that notices any change. */
const MAX_LIST = 6;
const MAX_TEXT = 300;
const MAX_LINES = 150;

export const summary = (value: string | Uint8Array) =>
  `<${value.length} ${typeof value === "string" ? "characters" : "bytes"}, ${sha(value).slice(0, 12)}>`;

/** The order of keys means nothing in JSON. */
const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .toSorted(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, child]) => [key, sortKeys(child)]),
  );
};

const print = (
  value: unknown,
  depth: number,
  width: number,
  indent = "",
): string => {
  if (typeof value === "string" && value.length > MAX_TEXT) {
    return `${JSON.stringify(value.slice(0, 60))}… ${summary(value)}`;
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "undefined";
  }
  if (depth === 0) return summary(JSON.stringify(value));

  const inner = `${indent}  `;
  const isList = Array.isArray(value);
  const parts = isList
    ? value.map((child) => print(child, depth - 1, width, inner))
    : Object.entries(value).map(
        ([key, child]) =>
          `${JSON.stringify(key)}: ${print(child, depth - 1, width, inner)}`,
      );
  if (isList && parts.length > MAX_LIST) {
    const rest = `… ${parts.length - 2} more ${summary(JSON.stringify(value))}`;
    parts.splice(2, Infinity, rest);
  }
  const [open, close] = isList ? "[]" : "{}";
  const line = `${open}${parts.join(", ")}${close}`;
  if (indent.length + line.length <= width && !line.includes("\n")) {
    return line;
  }
  return `${open}\n${parts.map((part) => `${inner}${part}\n`).join("")}${indent}${close}`;
};

/** Readable JSON. Text that isn't JSON stays as it is. */
export const show = (value: unknown, width = MAX_LINE) => {
  const isJson = typeof value === "string" && /^[{[]/.test(value);
  const sorted = sortKeys(isJson ? JSON.parse(value) : value);
  const full = print(sorted, Infinity, width);
  return full.split("\n").length > MAX_LINES ? print(sorted, 3, width) : full;
};

export const describeAnswer = (headers: Headers, bytes: Uint8Array) => {
  const type = headers.get("content-type") ?? "";
  if (bytes.length === 0) return "";
  if (type.includes("json")) return show(new TextDecoder().decode(bytes));
  return type.startsWith("text/plain")
    ? new TextDecoder().decode(bytes)
    : summary(bytes);
};

/** A line of the logger, or an error itself. */
export const describeError = (error: unknown) => {
  const [line = ""] = (
    error instanceof Error || typeof error === "string"
      ? String(error)
      : JSON.stringify(error)
  ).split("\n");
  const { message, cause } = line.startsWith("{") ? JSON.parse(line) : {};
  return [message ?? line, cause].filter(Boolean).join(": ");
};

type Rows = ReadonlyMap<string, Readonly<Record<string, unknown>>>;

export const describeChanges = (before: Rows, after: Rows) => {
  const ids = [...new Set([...before.keys(), ...after.keys()])].toSorted();
  return ids.flatMap((id) => {
    const old = before.get(id);
    const row = after.get(id);
    if (!row) return [`- ${id}`];
    if (!old) return [`+ ${id} ${show(row, Infinity)}`];
    return Object.keys(row).flatMap((column) => {
      const from = show(old[column]);
      const to = show(row[column]);
      return from === to ? [] : [`~ ${id} ${column}: ${from} -> ${to}`];
    });
  });
};

const TODAY = new Date().toISOString().slice(0, 10);

/** The clock of the database is the only one that isn't ours. */
const TIMES = /\b(\d{4}-\d\d-\d\d)([T ])\d\d:\d\d:\d\d(\.\d+)?(?![\d.])/g;
const [DAY, TIME] = NOW.toISOString().slice(0, 19).split("T");

/** Hides what is random or secret, and says whose account an id is. */
export const tidy = (text: string) => {
  const seen: Array<string> = [];
  return Object.entries(ID)
    .reduce(
      (text, [player, id]) => text.replaceAll(id, `<id of ${player}>`),
      text,
    )
    .replace(/(patreon-choice=[^;]*\.)[^.;]+/g, "$1<signature>")
    .replace(TIMES, (time, day: string, separator: string) =>
      day < TODAY ? time : `${DAY}${separator}${TIME}`,
    )
    .replace(/\b[0-9a-f]{64}\b/g, (value) => {
      if (!seen.includes(value)) seen.push(value);
      return `<token ${seen.indexOf(value) + 1}>`;
    });
};
