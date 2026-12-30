import { Predicate } from "effect";

export interface Answer {
  readonly status: number;
  readonly headers: { readonly [name: string]: string | undefined };
  readonly body: unknown;
}

/** The runtime sets these, not our code. */
const IGNORED = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "date",
  "keep-alive",
  "transfer-encoding",
]);

const show = (value: unknown) => {
  const text = JSON.stringify(value) ?? "nothing";
  return text.length > 80 ? `${text.slice(0, 80)}…` : text;
};

/** Where two values aren't the same. The order of keys means nothing in JSON. */
const compare = (
  before: unknown,
  after: unknown,
  path: string,
): ReadonlyArray<string> => {
  if (Object.is(before, after)) return [];
  // Written in another way now. Following them shows if they mean the same.
  if (path.endsWith("Cursor") && before !== null && after !== null) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    return before.length === after.length
      ? before.flatMap((item, i) => compare(item, after[i], `${path}[]`))
      : [`${path}: ${before.length} -> ${after.length} items`];
  }
  if (
    Predicate.isReadonlyObject(before) &&
    Predicate.isReadonlyObject(after) &&
    Array.isArray(before) === Array.isArray(after)
  ) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].flatMap((key) =>
      compare(
        Reflect.get(before, key),
        Reflect.get(after, key),
        `${path}.${key}`,
      ),
    );
  }
  return [`${path}: ${show(before)} -> ${show(after)}`];
};

const headersOf = ({ headers }: Answer) =>
  Object.fromEntries(
    Object.entries(headers)
      .filter(([name]) => !IGNORED.has(name))
      .map(([name, value]) => [name, value?.replace(/; ?charset=utf-8/i, "")]),
  );

export const differences = (before: Answer, after: Answer) => [
  ...compare(before.status, after.status, "status"),
  ...compare(headersOf(before), headersOf(after), "header"),
  ...compare(before.body, after.body, "body"),
];
