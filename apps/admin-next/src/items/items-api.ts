import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ItemsTag = Query.Tag("items");

export const ITEMS_PER_PAGE = 50;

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

export const ItemSort = Schema.Literals(["id", "loggedAt"]);
export type ItemSort = typeof ItemSort.Type;

export const ItemFilter = Schema.Struct({
  accountId: AccountId,
  page: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  sort: ItemSort,
  itemId: Schema.NullOr(ItemId),
});
export interface ItemFilter extends Schema.Schema.Type<typeof ItemFilter> {}

export const ItemPage = Schema.Struct({
  items: Schema.Array(Item),
  /** How many the filter lets through. */
  matching: Schema.Finite,
  unique: Schema.Finite,
  quantity: Schema.Finite,
});
export interface ItemPage extends Schema.Schema.Type<typeof ItemPage> {}

const success = HttpApiSchema.NoContent;

export class ItemsApi extends HttpApiGroup.make("items")
  .add(
    HttpApiEndpoint.post("list", "/list", {
      payload: ItemFilter,
      success: ItemPage,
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
