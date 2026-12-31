import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ItemsTag = Query.Tag("items");

export const ItemId = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: 2147483647 }),
);
export const Quantity = ItemId;

export const Item = Schema.Struct({
  id: ItemId,
  quantity: Schema.Int,
  loggedAt: Timestamp,
});
export interface Item extends Schema.Schema.Type<typeof Item> {}

const success = HttpApiSchema.NoContent;

export class ItemsApi extends HttpApiGroup.make("items")
  .add(
    /** All of them, newest first. */
    HttpApiEndpoint.post("list", "/list", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: Schema.Array(Item),
    }),
    /** Zero takes the item away. */
    HttpApiEndpoint.post("setQuantity", "/set-quantity", {
      payload: Schema.Struct({
        accountId: AccountId,
        itemId: ItemId,
        quantity: Quantity,
      }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("remove", "/remove", {
      payload: Schema.Struct({
        accountId: AccountId,
        itemIds: Schema.NonEmptyArray(ItemId),
      }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("clear", "/clear", {
      payload: Schema.Struct({ accountId: AccountId }),
      success,
      error: NotDone,
    }),
  )
  .prefix("/items") {}
