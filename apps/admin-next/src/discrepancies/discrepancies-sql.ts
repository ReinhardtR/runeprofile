import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { Timestamp } from "../api/timestamp.ts";
import { ItemId } from "../items/items-api.ts";

const ItemActivity = Schema.Struct({
  id: Schema.String,
  type: Schema.Literals(["new_item_obtained", "pet_obtained"]),
  itemId: ItemId,
  /** Of a pet. Old ones don't say, and are a first one. */
  count: Schema.Finite,
  createdAt: Timestamp,
});
export interface ItemActivity extends Schema.Schema.Type<typeof ItemActivity> {}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** What we said they got of these items, newest first. */
  const listItemActivities = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountId: AccountId,
        itemIds: Schema.Array(ItemId),
      }),
      Result: ItemActivity,
      execute: ({ accountId, itemIds }) => sql`
        select
          id,
          type,
          (data->>'itemId')::int as item_id,
          coalesce((data->>'count')::int, 1) as count,
          created_at
        from activities
        where account_id = ${accountId}
          and type in ('new_item_obtained', 'pet_obtained')
          and (data->>'itemId')::int = any(${itemIds}::int[])
        order by created_at desc, id desc
      `,
    }),
    Effect.orDie,
  );

  const hasAccount = flow(
    SqlSchema.findOne({
      Request: AccountId,
      Result: Schema.Struct({ hasAccount: Schema.Boolean }),
      execute: (accountId) => sql`
        select exists(select from accounts where id = ${accountId})
          as has_account
      `,
    }),
    Effect.orDie,
  );

  return { listItemActivities, hasAccount };
});
