import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

const Numbers = Schema.Array(Schema.Finite);

export const Month = Schema.Struct({
  month: Schema.String,
  days: Numbers,
  metrics: Numbers,
  totals: Numbers,
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const findLastMonth = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Month,
      execute: (id) => sql`
        select month::text, days, metrics, totals from player_history
        where account_id = ${id}
        -- Not the text above, which has no index.
        order by player_history.month desc
        limit 1
      `,
    }),
    Effect.orDie,
  );

  /** The last one there is of that day or before it. */
  const findMonthOf = flow(
    SqlSchema.findOneOption({
      Request: Schema.Struct({ id: AccountId, day: Schema.String }),
      Result: Month,
      execute: ({ id, day }) => sql`
        select month::text, days, metrics, totals from player_history
        where account_id = ${id} and player_history.month <= ${day}::date
        order by player_history.month desc
        limit 1
      `,
    }),
    Effect.orDie,
  );

  const saveMonth = flow(
    SqlSchema.void({
      Request: Schema.Struct({ accountId: AccountId, ...Month.fields }),
      execute: ({ accountId, month, days, metrics, totals }) => sql`
        insert into player_history (account_id, month, days, metrics, totals)
        values (
          ${accountId}, ${month},
          ${days}::int[], ${metrics}::int[], ${totals}::int[]
        )
        on conflict (account_id, month) do update set
          days = excluded.days,
          metrics = excluded.metrics,
          totals = excluded.totals
      `,
    }),
    Effect.orDie,
  );

  const removeMonthsAfter = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, month: Schema.String }),
      execute: ({ id, month }) => sql`
        delete from player_history where account_id = ${id} and month > ${month}
      `,
    }),
    Effect.orDie,
  );

  const setTotalsDay = flow(
    SqlSchema.void({
      Request: Schema.Struct({ id: AccountId, day: Schema.String }),
      execute: ({ id, day }) =>
        sql`update accounts set totals_day = ${day} where id = ${id}`,
    }),
    Effect.orDie,
  );

  return {
    findLastMonth,
    findMonthOf,
    saveMonth,
    removeMonthsAfter,
    setTotalsDay,
  };
});
