import { Predicate, Schema } from "effect";

import {
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
} from "@runeprofile/runescape/collection-log";

/**
 * As saved. The names are whatever a chat message claimed, often offensive, so
 * only show those that a page of the collection log has a line for.
 */
export const BossRecords = Schema.Struct({
  /** By the name that the plugin has for a boss. */
  killCounts: Schema.Record(Schema.String, Schema.Finite),
  /** In seconds. */
  personalBests: Schema.Record(Schema.String, Schema.Finite),
});
export interface BossRecords extends Schema.Schema.Type<typeof BossRecords> {}

const page = Schema.String.annotate({
  description: "Collection log page the record belongs to",
  examples: ["Chambers of Xeric"],
});

export const KillCount = Schema.Struct({
  page,
  label: Schema.String.annotate({
    description: "What is counted",
    examples: ["Rumours Completed"],
  }),
  count: Schema.Finite,
}).annotate({ identifier: "KillCount" });
export interface KillCount extends Schema.Schema.Type<typeof KillCount> {}

export const PersonalBest = Schema.Struct({
  page,
  label: Schema.String.annotate({ description: "What the time is for" }),
  seconds: Schema.Finite.annotate({ description: "Time in seconds" }),
  extra: Schema.Boolean.annotate({
    description: "Whether the in-game collection log page lacks this time",
  }),
}).annotate({ identifier: "PersonalBest" });
export interface PersonalBest extends Schema.Schema.Type<typeof PersonalBest> {}

export const PersonalBestTable = Schema.Struct({
  page,
  columns: Schema.Array(Schema.String).annotate({
    description:
      "Column names, such as the raid's modes. A lone empty name means the table needs no header.",
  }),
  rows: Schema.Array(
    Schema.Struct({
      label: Schema.String.annotate({
        description: "Row name, such as the team size",
      }),
      seconds: Schema.Array(Schema.NullOr(Schema.Finite)).annotate({
        description: "Time in seconds per column, null when unknown",
      }),
    }),
  ),
}).annotate({ identifier: "PersonalBestTable" });
export interface PersonalBestTable extends Schema.Schema.Type<
  typeof PersonalBestTable
> {}

/** A line on a page of the collection log. */
export const Counter = Schema.Struct({
  label: Schema.String,
  shortLabel: Schema.optionalKey(Schema.String),
  type: Schema.Literals(["kc", "pb"]),
  /** Null when unknown. */
  value: Schema.NullOr(Schema.Finite),
});
export interface Counter extends Schema.Schema.Type<typeof Counter> {}

const PAGES = COLLECTION_LOG_TABS.flatMap((tab) => tab.pages);

/** The first of the names that is saved. */
const firstOf = (
  saved: { readonly [name: string]: number },
  names: ReadonlyArray<string> = [],
) => names.map((name) => saved[name]).find(Predicate.isNotUndefined);

export const countersOf = (
  { counters = [] }: Pick<CollectionLogPage, "counters">,
  records: BossRecords,
): ReadonlyArray<Counter> =>
  counters.map(({ label, shortLabel, type, keys }) => ({
    label,
    ...(shortLabel === undefined ? {} : { shortLabel }),
    type,
    value:
      firstOf(
        type === "kc" ? records.killCounts : records.personalBests,
        keys,
      ) ?? null,
  }));

/**
 * The kill counts that the hiscores don't have, such as Hunter rumours. The
 * website reads the others there.
 */
export const nonHiscoreKillCountsOf = ({
  killCounts,
}: BossRecords): ReadonlyArray<KillCount> =>
  PAGES.flatMap(({ name, counters = [] }) =>
    counters.flatMap(({ type, hiscore, label, keys }) => {
      const count = firstOf(killCounts, keys);
      return type === "kc" && hiscore === undefined && count !== undefined
        ? [{ page: name, label, count }]
        : [];
    }),
  );

export const personalBestsOf = ({
  personalBests,
}: BossRecords): ReadonlyArray<PersonalBest> =>
  PAGES.flatMap(({ name, counters = [], personalBestTable }) =>
    counters.flatMap(({ type, label, keys = [], extra = false }) => {
      if (type !== "pb") return [];
      const { columns = [], rows = [] } = personalBestTable ?? {};
      const inTable = columns.filter(({ key }) => keys.includes(key));
      // The table already has a row for it.
      if (extra && inTable.length > 0) return [];
      // The time that Chat Commands saves for any team size can be slower than
      // the one it saves for a size.
      const times = [
        firstOf(personalBests, keys),
        ...inTable.flatMap(({ key }) =>
          rows.map(({ suffix }) => personalBests[key + suffix]),
        ),
      ].filter(Predicate.isNotUndefined);
      return times.length === 0
        ? []
        : [{ page: name, label, seconds: Math.min(...times), extra }];
    }),
  );

/** Without the rows and columns that have no times. */
export const personalBestTablesOf = ({
  personalBests,
}: BossRecords): ReadonlyArray<PersonalBestTable> =>
  PAGES.flatMap(({ name, personalBestTable: table }) => {
    if (table === undefined) return [];
    const columns = table.columns.flatMap(({ label = "", key }) => {
      const times = table.rows.map(
        ({ suffix }) => personalBests[key + suffix] ?? null,
      );
      const known = times.filter(Predicate.isNotNull);
      return known.length === 0
        ? []
        : [{ label, times, fastest: Math.min(...known) }];
    });
    if (columns.length === 0) return [];
    return [
      {
        page: name,
        columns: columns.map(({ label }) => label),
        rows: table.rows
          .map((row, i) => ({
            label: row.label,
            seconds: columns.map(({ times, fastest }) =>
              row.fastest ? fastest : (times[i] ?? null),
            ),
          }))
          .filter(({ seconds }) => seconds.some(Predicate.isNotNull)),
      },
    ];
  });
