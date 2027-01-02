import { Array, Effect, String } from "effect";
import { SqlClient } from "effect/sql";

type Row = { readonly [column: string]: unknown };

/**
 * Saves rows for a test. Postgres turns the values into what the columns are,
 * and columns that aren't there get their default.
 */
export const insert = (table: string, rows: Row | ReadonlyArray<Row>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* Effect.forEach(
      Array.ensure(rows),
      (row) => {
        const columns = sql.csv(
          Object.keys(row).map((column) => sql`${sql(column)}`),
        );
        const json = JSON.stringify(
          Object.fromEntries(
            Object.entries(row).map(([column, value]) => [
              String.camelToSnake(column),
              value,
            ]),
          ),
        );
        return sql`
          insert into ${sql(table)} (${columns})
          select ${columns}
          from json_populate_record(null::${sql(table)}, ${json}::json)
        `;
      },
      { discard: true },
    );
  }).pipe(Effect.orDie);
