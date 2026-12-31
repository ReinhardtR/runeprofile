import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import {
  ITEMS_PER_PAGE,
  Item,
  ItemFilter,
  ItemId,
  type ItemSort,
  Quantity,
} from "./items-api.ts";

const SORT_COLUMNS = {
  id: "id",
  loggedAt: "logged_at",
} satisfies Record<ItemSort, string>;

const Selection = Schema.Struct({
  accountId: AccountId,
  itemIds: Schema.Array(ItemId),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: ItemFilter,
      Result: Item,
      execute: ({ accountId, itemId, page, sort }) => sql`
        select item.*
        from player_items, unnest(ids, quantities, player_items.logged_at)
          as item(id, quantity, logged_at)
        where account_id = ${accountId}
          and (${itemId}::int is null or item.id = ${itemId}::int)
        order by item.${sql(SORT_COLUMNS[sort])} desc, item.id desc
        limit ${ITEMS_PER_PAGE}
        offset ${(page - 1) * ITEMS_PER_PAGE}
      `,
    }),
    Effect.orDie,
  );

  const count = flow(
    SqlSchema.findOne({
      Request: ItemFilter,
      Result: Schema.Struct({
        matching: Schema.Finite,
        unique: Schema.Finite,
        quantity: Schema.Finite,
      }),
      execute: ({ accountId, itemId }) => sql`
        select
          count(*)::int as "unique",
          (count(*) filter (where item.id = coalesce(${itemId}::int, item.id)))::int
            as matching,
          coalesce(sum(item.quantity), 0)::float8 as quantity
        from player_items, unnest(ids, quantities) as item(id, quantity)
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** Comes before every change: they may be syncing right now. */
  const lock = flow(
    SqlSchema.findOneOption({
      Request: AccountId,
      Result: Schema.Struct({ id: AccountId }),
      execute: (id) =>
        sql`select id from accounts where id = ${id} for no key update`,
    }),
    Effect.orDie,
  );

  const remove = flow(
    SqlSchema.void({
      Request: Selection,
      execute: ({ accountId, itemIds }) => sql`
        update player_items set (ids, quantities, logged_at) = (
          select
            coalesce(array_agg(item.id order by place), '{}'),
            coalesce(array_agg(item.quantity order by place), '{}'),
            coalesce(array_agg(item.logged_at order by place), '{}')
          from unnest(ids, quantities, player_items.logged_at)
            with ordinality as item(id, quantity, logged_at, place)
          where item.id <> all(${itemIds}::int[])
        )
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  /** Only of items that they have. */
  const setQuantities = flow(
    SqlSchema.void({
      Request: Schema.Struct({
        ...Selection.fields,
        quantities: Schema.Array(Quantity),
      }),
      execute: ({ accountId, itemIds, quantities }) => sql`
        update player_items set quantities = array(
          select coalesce(change.quantity, item.quantity)
          from unnest(ids, quantities)
            with ordinality as item(id, quantity, place)
          left join unnest(${itemIds}::int[], ${quantities}::int[])
            as change(id, quantity) on change.id = item.id
          order by place
        )
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  const findWithAll = flow(
    SqlSchema.findOneOption({
      Request: Selection,
      Result: Schema.Struct({ accountId: AccountId }),
      execute: ({ accountId, itemIds }) => sql`
        select account_id from player_items
        where account_id = ${accountId} and ids @> ${itemIds}::int[]
      `,
    }),
    Effect.orDie,
  );

  const clear = flow(
    SqlSchema.void({
      Request: AccountId,
      execute: (accountId) => sql`
        update player_items set ids = '{}', quantities = '{}', logged_at = '{}'
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  return { list, count, lock, findWithAll, remove, setQuantities, clear };
});
