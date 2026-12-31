import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";
import { ItemId, Quantity } from "../items/items-api.ts";

export const DiscrepanciesTag = Query.Tag("discrepancies");

/** What the plugin says they have, next to what we have. */
const ItemDifference = Schema.Struct({
  itemId: ItemId,
  realQuantity: Quantity,
  storedQuantity: Schema.Int,
});

/** Saved by the API when a full collection log doesn't match ours. */
export const Discrepancy = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  items: Schema.Array(ItemDifference),
  detectedAt: Schema.String,
  inputItemCount: Schema.Finite,
  storedItemCount: Schema.Finite,
});
export interface Discrepancy extends Schema.Schema.Type<typeof Discrepancy> {}

export const ListedDiscrepancy = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  detectedAt: Schema.String,
  toRemove: Schema.Finite,
  toChange: Schema.Finite,
});
export interface ListedDiscrepancy extends Schema.Schema.Type<
  typeof ListedDiscrepancy
> {}

export const DiscrepancyDetails = Schema.Struct({
  ...Discrepancy.fields,
  /** Or the account was deleted since. */
  hasAccount: Schema.Boolean,
  items: Schema.Array(
    Schema.Struct({
      ...ItemDifference.fields,
      /** When we last said that they got it. Only of what they don't have. */
      announcedAt: Schema.NullOr(Timestamp),
    }),
  ),
  /** How many activities aren't true when this is. */
  falseActivities: Schema.Finite,
});
export interface DiscrepancyDetails extends Schema.Schema.Type<
  typeof DiscrepancyDetails
> {}

export const Reconciled = Schema.Struct({
  itemsRemoved: Schema.Finite,
  itemsChanged: Schema.Finite,
  activitiesRemoved: Schema.Finite,
});
export interface Reconciled extends Schema.Schema.Type<typeof Reconciled> {}

/** The one that the admin saw. A later sync can save another one. */
const seen = { accountId: AccountId, detectedAt: Schema.String };

export class DiscrepanciesApi extends HttpApiGroup.make("discrepancies")
  .add(
    /** Newest first, of the first hundred. */
    HttpApiEndpoint.get("list", "/", {
      success: Schema.Array(ListedDiscrepancy),
    }),
    /** Null when there is none. */
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ accountId: AccountId }),
      success: Schema.NullOr(DiscrepancyDetails),
    }),
    /** Makes what we have what the plugin said. */
    HttpApiEndpoint.post("reconcile", "/reconcile", {
      payload: Schema.Struct(seen),
      success: Reconciled,
      error: NotDone,
    }),
    HttpApiEndpoint.post("removeItems", "/remove-items", {
      payload: Schema.Struct({
        ...seen,
        itemIds: Schema.NonEmptyArray(ItemId),
      }),
      success: Reconciled,
      error: NotDone,
    }),
    HttpApiEndpoint.post("dismiss", "/dismiss", {
      payload: Schema.Struct(seen),
      success: HttpApiSchema.NoContent,
      error: NotDone,
    }),
  )
  .prefix("/discrepancies") {}
