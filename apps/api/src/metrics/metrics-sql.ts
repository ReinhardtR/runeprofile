import { Array, Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { StoredAccountType } from "@runeprofile/domain/account";
import { PerksOfSupport } from "@runeprofile/domain/perks";

import { isNotBanned } from "../bans/bans-sql.ts";
import { support } from "../supporters/supporters-sql.ts";

const Place = Schema.Struct({
  leaderboard: Schema.Literals(["clog", "purples"]),
  username: Schema.String,
  accountType: StoredAccountType,
  perks: PerksOfSupport,
  obtained: Schema.Finite,
  quantity: Schema.Finite,
  items: Schema.Array(
    Schema.Struct({ id: Schema.Finite, quantity: Schema.Finite }),
  ),
});
export interface Place extends Schema.Schema.Type<typeof Place> {}

const LEADERBOARD_SIZE = 10;

const arrayOf = (ids: ReadonlyArray<number>) => `{${ids.join(",")}}`;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /**
   * Counting takes seconds. Postgres keeps an estimate that is at most a few
   * percent off.
   */
  const estimateCounts = flow(
    SqlSchema.findOne({
      Request: Schema.Void,
      Result: Schema.Struct({
        totalAccounts: Schema.Finite,
        totalActivities: Schema.Finite,
      }),
      execute: () => sql`
        select
          greatest(max(reltuples) filter (where relname = 'accounts'), 0)::float8
            as total_accounts,
          greatest(max(reltuples) filter (where relname = 'activities'), 0)::float8
            as total_activities
        from pg_class
        join pg_namespace on pg_namespace.oid = relnamespace
        where nspname = current_schema()
      `,
    }),
    Effect.orDie,
  );

  /**
   * The best of both leaderboards. Who has the same as someone else, but had it first,
   * is above them.
   */
  const findBest = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        clogItemIds: Schema.Array(Schema.Int),
        purpleItemIds: Schema.Array(Schema.Int),
      }),
      Result: Place,
      execute: ({ clogItemIds, purpleItemIds }) => {
        const isClog = sql`item.id = any(${arrayOf(clogItemIds)}::int[])`;
        const isPurple = sql`item.id = any(${arrayOf(purpleItemIds)}::int[])`;
        // In the query itself, and in this order, or Postgres can't tell that
        // the event's index is about the same items.
        const all = sql.literal(
          `'${arrayOf(Array.union(clogItemIds, purpleItemIds))}'::int[]`,
        );
        const columns = sql`
          username, account_type, ${support(sql)} as perks, obtained, quantity, items
        `;
        return sql`
          with player as materialized (
            select
              account_id,
              (count(*) filter (where ${isClog}))::int as obtained,
              max(item.logged_at) filter (where ${isClog}) as last_clog,
              coalesce(sum(item.quantity) filter (where ${isPurple}), 0)::int
                as quantity,
              max(item.logged_at) filter (where ${isPurple}) as last_purple,
              json_agg(json_build_object('id', item.id, 'quantity', item.quantity))
                as items
            from
              player_items,
              unnest(ids, quantities, player_items.logged_at)
                as item(id, quantity, logged_at)
            where ids && ${all} and item.id = any(${all}) and item.quantity > 0
            group by account_id
          )
          (
            select 'clog' as leaderboard, ${columns}
            from player join accounts on accounts.id = account_id
            where obtained > 0 and ${isNotBanned(sql)}
            order by obtained desc, last_clog, username
            limit ${LEADERBOARD_SIZE}
          )
          union all
          (
            select 'purples' as leaderboard, ${columns}
            from player join accounts on accounts.id = account_id
            where quantity > 0 and ${isNotBanned(sql)}
            order by quantity desc, last_purple, username
            limit ${LEADERBOARD_SIZE}
          )
        `;
      },
    }),
    Effect.orDie,
  );

  return { estimateCounts, findBest };
});
