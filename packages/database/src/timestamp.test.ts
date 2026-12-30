import { assert, it, layer } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import * as Postgres from "./testing/postgres.ts";
import { Timestamp, fromEpochMicros, toEpochMicros } from "./timestamp.ts";

const Row = Schema.Struct({
  value: Timestamp,
  text: Schema.String,
  list: Schema.Array(Timestamp),
});

layer(Postgres.layer)("Timestamp", (it) => {
  it.effect("reads a timestamp exactly as Postgres writes it", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* SqlSchema.findAll({
        Request: Schema.Void,
        Result: Row,
        execute: () => sql`
          select value, value::text as text, array[value, value] as list
          from (
            select timestamp '1990-01-01' + random() * interval '60 years' as value
            from generate_series(1, 2000)
            union all
            select date_trunc('second', now()::timestamp)
            union all
            select timestamp '2026-01-15 12:00:00.1'
            union all
            select timestamp '1999-12-31 23:59:59.999999'
          ) as samples
        `,
      })(undefined);
      assert.strictEqual(rows.length, 2003);
      for (const { value, text, list } of rows) {
        assert.strictEqual<string>(value, text);
        assert.deepStrictEqual<ReadonlyArray<string>>(list, [text, text]);
        assert.strictEqual(fromEpochMicros(toEpochMicros(value)), value);
      }
    }),
  );

  it.effect("writes one back without losing the microseconds", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const value = "2026-01-15 12:00:00.123456";
      const rows = yield* SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ value: Timestamp }),
        execute: (text) => sql`select ${text}::timestamp as value`,
      })(value);
      assert.strictEqual<string | undefined>(rows[0]?.value, value);
    }),
  );
});

/** The years 1 to 9999. */
const Micros = Schema.Int.check(
  Schema.isBetween({
    minimum: Date.UTC(2000, 0, 1) * 1000 - 1999 * 365 * 86_400_000_000,
    maximum: Number.MAX_SAFE_INTEGER,
  }),
);
it.prop(
  "a number of microseconds comes back as it was",
  [Micros],
  ([micros]) => {
    assert.strictEqual(toEpochMicros(fromEpochMicros(micros)), micros);
  },
);
