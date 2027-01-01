import { Effect, Schema, flow } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

import { AccountId } from "@runeprofile/domain/account";

import { Timestamp } from "../api/timestamp.ts";
import { ItemId } from "../items/items-api.ts";

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  /** What we said they got of these items, newest first. */
  const listItemActivities = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountId: AccountId,
        itemIds: Schema.Array(ItemId),
      }),
      Result: Schema.Struct({
        id: Schema.String,
        type: Schema.Literals(["new_item_obtained", "pet_obtained"]),
        itemId: ItemId,
        createdAt: Timestamp,
      }),
      execute: ({ accountId, itemIds }) => sql`
        select
          id,
          type,
          (data->>'itemId')::int as item_id,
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

  /** When we last said that they got it, for many players at once. */
  const listAnnounced = flow(
    SqlSchema.findAll({
      Request: Schema.Struct({
        accountIds: Schema.Array(AccountId),
        itemIds: Schema.Array(ItemId),
      }),
      Result: Schema.Struct({
        accountId: AccountId,
        itemId: ItemId,
        announcedAt: Timestamp,
      }),
      execute: ({ accountIds, itemIds }) => sql`
        select
          account_id,
          (data->>'itemId')::int as item_id,
          max(created_at) as announced_at
        from activities
        where account_id = any(${accountIds}::text[])
          and type = 'new_item_obtained'
          and (data->>'itemId')::int = any(${itemIds}::int[])
        group by account_id, item_id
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

  return { listItemActivities, listAnnounced, hasAccount };
});
