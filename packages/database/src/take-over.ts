import { Array, Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import * as Migrator from "effect/sql/Migrator";

import * as Migrations from "./migrations.ts";
import * as TablesSql from "./tables-sql.ts";

/**
 * For a database that the old code made, like production: it has the tables of
 * the first migration, but nothing says so.
 */

const lineOf = ({ table, definition }: TablesSql.Part) =>
  `${table}: ${definition}`;

const foreignKey = (table: string) =>
  `${table}: constraint ${table}_account_id_accounts_id_fk FOREIGN KEY (account_id) REFERENCES accounts(id)`;

/**
 * The first migration of the old code made these. Production lost them, so ours
 * doesn't make them. Our code works with them too.
 */
const MAY_BE_THERE = new Set(
  ["activities", "combat_achievement_tiers", "discord_users"].map(foreignKey),
);

/** Made by hand for the event of the front page, see `FRONTPAGE_EVENT`. */
const EVENT_INDEX =
  /^player_items: CREATE INDEX \w+ ON public\.player_items USING btree \(account_id\) WHERE \(ids && '\{[\d,]+\}'::integer\[\]\)$/;

const mayBeThere = (line: string) =>
  MAY_BE_THERE.has(line) || EVENT_INDEX.test(line);

/** What is in the public tables, to compare with another database. */
export const tables = Effect.gen(function* () {
  const queries = yield* TablesSql.make;
  return yield* queries.findParts();
});

export interface Differences {
  readonly missing: ReadonlyArray<string>;
  readonly extra: ReadonlyArray<string>;
  /** Not of our migrations, but no problem. */
  readonly accepted: ReadonlyArray<string>;
  /** Our code doesn't know them, so they are in nobody's way. */
  readonly otherTables: ReadonlyArray<string>;
}

export const differencesWith = (
  expected: ReadonlyArray<TablesSql.Part>,
  found: ReadonlyArray<TablesSql.Part>,
): Differences => {
  const known = new Set(expected.map(({ table }) => table));
  const isOurs = ({ table }: TablesSql.Part) => known.has(table);
  const lines = found.filter(isOurs).map(lineOf);
  const expectedLines = expected.map(lineOf);
  const more = Array.difference(lines, expectedLines).sort();
  const others = found.filter((part) => !isOurs(part));
  return {
    missing: Array.difference(expectedLines, lines).sort(),
    extra: more.filter((line) => !mayBeThere(line)),
    accepted: more.filter(mayBeThere),
    otherTables: Array.dedupe(others.map(({ table }) => table)).sort(),
  };
};

export class OtherTables extends Schema.TaggedError<OtherTables>()(
  "OtherTables",
  { missing: Schema.Array(Schema.String), extra: Schema.Array(Schema.String) },
) {}

/** The migrations that this database had. Empty when nobody kept track. */
export const recorded = Effect.gen(function* () {
  const queries = yield* TablesSql.make;
  const { exists } = yield* queries.hasBookkeeping();
  return exists ? yield* queries.findRecorded() : [];
});

/** Writes the row of the first migration in the way of Effect, without running it. */
const recordBaseline = Migrator.make({})({
  table: Migrations.TABLE,
  loader: Migrator.fromRecord({ [Migrations.BASELINE]: Effect.void }),
});

/**
 * Remembers that this database had the first migration, when its tables are the
 * same as those of a database that ran it. Does nothing the second time.
 */
export const takeOver = Effect.fn("takeOver")(function* (
  expected: ReadonlyArray<TablesSql.Part>,
) {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql.withTransaction(
    Effect.gen(function* () {
      if ((yield* recorded).length > 0) return false;
      const { missing, extra } = differencesWith(expected, yield* tables);
      if (missing.length + extra.length > 0) {
        return yield* new OtherTables({ missing, extra });
      }
      yield* recordBaseline;
      return true;
    }),
  );
});
