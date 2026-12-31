import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { Item, ItemId, Quantity } from "./items-api.ts";

const Selection = Schema.Struct({
  accountId: AccountId,
  itemIds: Schema.Array(ItemId),
});

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const list = flow(
    SqlSchema.findAll({
      Request: AccountId,
      Result: Item,
      execute: (accountId) => sql`
        select item.*
        from player_items, unnest(ids, quantities, player_items.logged_at)
          as item(id, quantity, logged_at)
        where account_id = ${accountId}
        order by item.logged_at desc, item.id desc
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

  /** Or what they do have in the game is posted as new when it comes back. */
  const comesBackQuietly = (accountId: string) => sql`
    with asked as (
      update accounts set force_resync_items = true where id = ${accountId}
    )
  `;

  const remove = flow(
    SqlSchema.void({
      Request: Selection,
      execute: ({ accountId, itemIds }) => sql`
        ${comesBackQuietly(accountId)}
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
        ${comesBackQuietly(accountId)}
        update player_items set ids = '{}', quantities = '{}', logged_at = '{}'
        where account_id = ${accountId}
      `,
    }),
    Effect.orDie,
  );

  return { list, lock, findWithAll, remove, setQuantities, clear };
});
