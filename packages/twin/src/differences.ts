import { Array, Order, Predicate, Record } from "effect";

import type { Change } from "./copies.ts";
import type { Answer, Happened } from "./side.ts";
import { hashOf, parseText } from "./sites.ts";

/** The runtime sets these, not our code. */
const IGNORED_HEADERS = new Set([
  "age",
  "connection",
  "content-encoding",
  "content-length",
  "date",
  "keep-alive",
  "transfer-encoding",
]);

/** Only the old code writes these: the new tables don't have them. */
export const IGNORED_TABLES = [
  "achievement_diary_tiers",
  "items",
  "quests",
  "skills",
];
/** Only one side has these. */
export const IGNORED_COLUMNS: {
  readonly [table: string]: ReadonlyArray<string>;
} = {
  accounts: ["banned"],
  hiscore_checks: ["kill_reports", "xp_known_at"],
};

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, child: unknown) =>
    Predicate.isReadonlyObject(child) && !Array.isArray(child)
      ? Object.fromEntries(
          Object.entries(child).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : child,
  ) ?? "nothing";

const show = (value: unknown) => {
  const text = canonical(value);
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

/* ---------- new ids ---------- */

/** What the worker and the database make instead of random ids. */
const NEW_ID = /7e57[0-9a-f]{4}/g;
const idsIn = (text: string): ReadonlyArray<string> => text.match(NEW_ID) ?? [];
const withoutIds = (text: string) => text.replaceAll(NEW_ID, "<new>");

/** Which new id of one side is which of the other. Each belongs to one. */
export class NewIds {
  readonly #after = new Map<string, string>();
  readonly #before = new Map<string, string>();

  #canBe(before: string, after: string) {
    return (
      (this.#after.get(before) ?? after) === after &&
      (this.#before.get(after) ?? before) === before
    );
  }

  fits(before: string, after: string) {
    const theirs = idsIn(after);
    return idsIn(before).every((id, i) => this.#canBe(id, theirs[i] ?? ""));
  }

  /** Whether the texts say the same. Remembers which ids go together. */
  areSame(before: string, after: string) {
    if (withoutIds(before) !== withoutIds(after)) return false;
    const theirs = idsIn(after);
    return idsIn(before).every((id, i) => {
      const other = theirs[i] ?? "";
      if (!this.#canBe(id, other)) return false;
      this.#after.set(id, other);
      this.#before.set(other, id);
      return true;
    });
  }
}

/* ---------- values ---------- */

/** Where two values aren't the same. The order of keys means nothing in JSON. */
const compare = (
  before: unknown,
  after: unknown,
  path: string,
  ids: NewIds,
  { isSorted = false } = {},
): ReadonlyArray<string> => {
  // Written in another way now. Following them shows if they mean the same.
  if (path.endsWith("Cursor") && before !== null && after !== null) return [];
  // What is wrong with a question is worded differently, but it's the same.
  if (/\.issues\[\]\.(?!path)/.test(path)) return [];
  if (typeof before === "string" && typeof after === "string") {
    return ids.areSame(before, after)
      ? []
      : [`${path}: ${show(before)} -> ${show(after)}`];
  }
  if (Object.is(before, after)) return [];
  if (Array.isArray(before) && Array.isArray(after)) {
    // The old code has them in the order the database happens to give.
    if (path.endsWith("combatAchievementTiers") && !isSorted) {
      const [a, b] = [before, after].map((tiers) =>
        Array.sortWith(tiers, canonical, Order.String),
      );
      return compare(a, b, path, ids, { isSorted: true });
    }
    const shared = Math.min(before.length, after.length);
    const rest = before.length > shared ? before[shared] : after[shared];
    return [
      ...before
        .slice(0, shared)
        .flatMap((item, i) => compare(item, after[i], `${path}[]`, ids)),
      ...(before.length === after.length
        ? []
        : [
            `${path}: ${before.length} -> ${after.length} items, like ${show(rest)}`,
          ]),
    ];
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
        ids,
      ),
    );
  }
  return [`${path}: ${show(before)} -> ${show(after)}`];
};

/* ---------- things with a name ---------- */

/** A row, a key in storage, or a place that is called. */
interface Thing {
  readonly kind: string;
  readonly name: string;
  readonly value: unknown;
}

/**
 * Finds the things of one side at the other. A new row can have another id
 * there, so what has one is found by what it says.
 */
const compareThings = (
  before: ReadonlyArray<Thing>,
  after: ReadonlyArray<Thing>,
  ids: NewIds,
): ReadonlyArray<string> => {
  const left = new Set(after);
  const isSameKind = (a: Thing, b: Thing) =>
    a.kind === b.kind && withoutIds(a.name) === withoutIds(b.name);

  const found = before.map((thing) => {
    const text = canonical(thing);
    const candidates = [...left].filter((other) => isSameKind(thing, other));
    const twin =
      idsIn(thing.name).length === 0
        ? candidates[0]
        : (candidates.find((other) => {
            const theirs = canonical(other);
            return (
              withoutIds(theirs) === withoutIds(text) && ids.fits(text, theirs)
            );
          }) ?? candidates.find((other) => other.name === thing.name));
    if (twin !== undefined) left.delete(twin);
    return { thing, twin };
  });

  return [
    ...found.flatMap(({ thing, twin }) => {
      const { kind, name, value } = thing;
      if (twin === undefined) {
        return [`${kind}: missing ${show(name)} ${show(value)}`];
      }
      const different = [
        ...compare(name, twin.name, "name", ids),
        ...compare(value, twin.value, "", ids),
      ];
      return different.map((what) => `${kind}${what} (${show(name)})`);
    }),
    ...[...left].map(
      ({ kind, name, value }) => `${kind}: extra ${show(name)} ${show(value)}`,
    ),
  ];
};

/** What became of each row, however many times it changed. */
const rowsOf = (changes: ReadonlyArray<Change>): ReadonlyArray<Thing> => {
  const rows = new Map<
    string,
    { table: string; key: string; before: unknown; after: unknown }
  >();
  for (const { table, key, before, after } of changes) {
    if (IGNORED_TABLES.includes(table)) continue;
    const clean = (row: Change["before"]) =>
      row &&
      Record.filter(row, (_, name) => !IGNORED_COLUMNS[table]?.includes(name));
    const nameOf = (row: Change["before"]) =>
      key.map((column) => String(row?.[column])).join(" ");
    if (before === null && after === null) {
      rows.set(table, { table, key: "all", before, after: "emptied" });
    }
    // An update can change the key, and then it's another row.
    if (before !== null) {
      const id = `${table} ${nameOf(before)}`;
      const known = rows.get(id);
      rows.set(id, {
        table,
        key: nameOf(before),
        before: known ? known.before : clean(before),
        after: null,
      });
    }
    if (after !== null) {
      const id = `${table} ${nameOf(after)}`;
      const known = rows.get(id);
      rows.set(id, {
        table,
        key: nameOf(after),
        before: known ? known.before : null,
        after: clean(after),
      });
    }
  }
  return [...rows.values()]
    .filter(({ before, after }) => canonical(before) !== canonical(after))
    .map(({ table, key, after }) => ({
      kind: `row ${table}`,
      name: key,
      value: after ?? "deleted",
    }))
    .sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
};

const grouped = <A>(
  items: ReadonlyArray<A>,
  kind: string,
  nameOf: (item: A) => string,
  valueOf: (item: A) => unknown,
): ReadonlyArray<Thing> =>
  Object.entries(Array.groupBy(items, nameOf)).map(([name, all]) => ({
    kind,
    name,
    value: all.map(valueOf),
  }));

const notesOf = ({ notes }: Happened, kinds: ReadonlyArray<string>) =>
  notes.flatMap((note) =>
    note.kind !== "error" && kinds.includes(note.kind) ? [note] : [],
  );

/** What is left there. How often it was written on the way is nobody's concern. */
const left = (things: ReadonlyArray<Thing>) =>
  things.map((thing) => ({
    ...thing,
    value: Array.isArray(thing.value) ? thing.value.at(-1) : thing.value,
  }));

const storageOf = (happened: Happened): ReadonlyArray<Thing> => [
  ...left(
    grouped(
      notesOf(happened, ["kv put", "kv delete"]),
      "kv",
      ({ key }) => key,
      (note) =>
        note.kind === "kv put"
          ? { ...note, value: parseText(note.value) }
          : note.kind,
    ),
  ),
  ...left(
    grouped(
      notesOf(happened, ["file put", "file delete"]),
      "file",
      ({ key }) => key,
      (note) =>
        note.kind === "file put"
          ? {
              ...note,
              bytes:
                note.bytes === null
                  ? null
                  : hashOf(Buffer.from(note.bytes, "base64")),
            }
          : note.kind,
    ),
  ),
  ...grouped(
    happened.notes.flatMap((note) =>
      note.kind === "rate limit" ? [note] : [],
    ),
    "rate limit",
    ({ name }) => name,
    ({ key, success }) => ({ key, success }),
  ),
];

/**
 * In the order they came, for each place that is called. Only reading is in no
 * order: that somebody was looked up before someone else changes nothing.
 */
const callsOf = ({ calls }: Happened) =>
  grouped(
    calls,
    "call",
    ({ method, url }) => {
      const { origin, pathname, searchParams } = new URL(url);
      searchParams.sort();
      const query = method === "GET" ? `?${searchParams}` : "";
      return `${method} ${origin}${pathname}${query}`;
    },
    ({ url, headers, body, status }) => ({
      query: Object.fromEntries(new URL(url).searchParams),
      headers,
      body,
      status,
    }),
  );

/** What happens at the same time comes in any order. */
const inAnyOrder = (things: ReadonlyArray<Thing>) =>
  things.map((thing) => ({
    ...thing,
    value: Array.isArray(thing.value)
      ? thing.value
          .map((value) => ({ value, text: withoutIds(canonical(value)) }))
          .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0))
          .map(({ value }) => value)
      : thing.value,
  }));

export const errorsOf = ({ notes }: Happened) =>
  notes.flatMap((note) => (note.kind === "error" ? [note.text] : []));

const headersOf = ({ headers }: Answer) =>
  Object.fromEntries(
    Object.entries(headers)
      .filter(([name]) => !IGNORED_HEADERS.has(name))
      .map(([name, value]) => [name, value?.replace(/; ?charset=utf-8/i, "")]),
  );

const readable = (answer: Answer) => ({
  status: answer.status,
  header: headersOf(answer),
  body: answer.body,
});

/** All that isn't the same in what a step did on both sides. */
export const differences = (
  before: Happened,
  after: Happened,
  ids: NewIds,
  options: { readonly isTogether?: boolean } = {},
): ReadonlyArray<string> => {
  const order = options.isTogether
    ? inAnyOrder
    : (things: ReadonlyArray<Thing>) => things;
  const answersOf = ({ answers }: Happened) => {
    const all = answers.map(readable);
    return options.isTogether
      ? Array.sortWith(all, canonical, (a, b) => (a < b ? -1 : a > b ? 1 : 0))
      : all;
  };
  const theirAnswers = answersOf(after);
  const errors = [errorsOf(before), errorsOf(after)] as const;

  return [
    // First, as these tell which new ids go together.
    ...compareThings(rowsOf(before.changes), rowsOf(after.changes), ids),
    ...answersOf(before).flatMap((answer, i) => {
      const other = theirAnswers[i];
      return other === undefined
        ? ["status: no answer"]
        : [
            ...compare(answer.status, other.status, "status", ids),
            ...compare(answer.header, other.header, "header", ids),
            ...compare(answer.body, other.body, "body", ids),
          ];
    }),
    ...compareThings(order(storageOf(before)), order(storageOf(after)), ids),
    ...compareThings(order(callsOf(before)), order(callsOf(after)), ids),
    // The texts can differ, as long as the same things go wrong.
    ...(errors[0].length === errors[1].length
      ? []
      : [
          `errors in the log: ${errors[0].length} -> ${errors[1].length} ${show(errors)}`,
        ]),
    ...[...before.calls, ...after.calls].flatMap(({ method, url, status }) =>
      status === null ? [`unexpected call: ${method} ${url}`] : [],
    ),
  ];
};
