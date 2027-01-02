import { Array, Effect, Record, Result } from "effect";
import { SqlClient } from "effect/sql";

type Row = { readonly [column: string]: unknown };

const allRows = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const tables = yield* sql<{ name: string }>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `;
  const rows = yield* Effect.forEach(tables, ({ name }) =>
    Effect.map(
      sql<{ row: Row }>`select to_jsonb(t) as row from ${sql(name)} as t`,
      (found) => [name, found.map(({ row }) => JSON.stringify(row))] as const,
    ),
  );
  return Record.fromEntries(rows);
}).pipe(Effect.orDie);

const parse = (rows: ReadonlyArray<string>): ReadonlyArray<Row> =>
  rows.map((row) => JSON.parse(row) as Row);

/**
 * What it changed in the whole database: the rows that went, and the rows that
 * came. A changed row is in both. Tables without a change are left out.
 */
export const changesOf = Effect.fnUntraced(function* <A, E, R>(
  work: Effect.Effect<A, E, R>,
) {
  const before = yield* allRows;
  const result = yield* work;
  const after = yield* allRows;
  const changes = Record.filterMap(after, (rows, table) => {
    const old = before[table] ?? [];
    const went = parse(Array.difference(old, rows));
    const came = parse(Array.difference(rows, old));
    return went.length + came.length === 0
      ? Result.failVoid
      : Result.succeed({ went, came });
  });
  return { result, changes };
});
