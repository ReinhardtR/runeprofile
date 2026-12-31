import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { TABLE } from "./migrations.ts";

const Part = Schema.Struct({
  table: Schema.String,
  /** A column, constraint, index or trigger, in the words of Postgres. */
  definition: Schema.String,
});
export interface Part extends Schema.Schema.Type<typeof Part> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** In no order: a column that came later is as good. */
  const findParts = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Part,
      execute: () => sql`
        with tables as (
          select oid, relname from pg_class
          where relnamespace = 'public'::regnamespace
            and relkind in ('r', 'p')
            and relname <> ${TABLE}
        )
        select relname as "table", concat(
          'column ', attname, ' ', format_type(atttypid, atttypmod),
          case when attnotnull then ' not null' end,
          case when attidentity <> '' then ' identity' end,
          case when attgenerated <> '' then ' generated' end,
          ' default ' || pg_get_expr(adbin, adrelid)
        ) as definition
        from tables
        join pg_attribute on attrelid = tables.oid
        left join pg_attrdef on adrelid = attrelid and adnum = attnum
        where attnum > 0 and not attisdropped
        union all
        select relname, concat(
          'constraint ', conname, ' ', pg_get_constraintdef(pg_constraint.oid)
        )
        from tables join pg_constraint on conrelid = tables.oid
        -- The columns say this already.
        where contype <> 'n'
        union all
        select relname, concat(
          pg_get_indexdef(indexrelid),
          case when not indisvalid then ' invalid' end
        )
        from tables join pg_index on indrelid = tables.oid
        union all
        select relname, pg_get_triggerdef(pg_trigger.oid)
        from tables join pg_trigger on tgrelid = tables.oid
        where not tgisinternal
      `,
    }),
    Effect.orDie,
  );

  const hasBookkeeping = flow(
    SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({ exists: Schema.Boolean }),
      execute: () => sql`select to_regclass(${TABLE}) is not null as exists`,
    }),
    Effect.orDie,
  );

  const findRecorded = flow(
    SqlSchema.findAll({
      Request: Schema.Void,
      Result: Schema.Struct({
        migrationId: Schema.Finite,
        name: Schema.String,
      }),
      execute: () => sql`
        select migration_id, name from ${sql(TABLE)} order by migration_id
      `,
    }),
    Effect.orDie,
  );

  return { findParts, hasBookkeeping, findRecorded };
});
