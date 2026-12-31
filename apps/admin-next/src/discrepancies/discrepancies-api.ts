import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";
import { ItemId } from "../items/items-api.ts";

export const DiscrepanciesTag = Query.Tag("discrepancies");

/** We have it, and their collection log in the game doesn't. */
const WrongItem = Schema.Struct({
  itemId: ItemId,
  storedQuantity: Schema.Int,
});

/** Saved by the API when we have items that aren't in a full log. */
export const Discrepancy = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  items: Schema.Array(WrongItem),
  detectedAt: Schema.String,
  inputItemCount: Schema.Finite,
  storedItemCount: Schema.Finite,
});
export interface Discrepancy extends Schema.Schema.Type<typeof Discrepancy> {}

export const ListedDiscrepancy = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  detectedAt: Schema.String,
  itemCount: Schema.Finite,
  /** Those that aren't there because of an old bug of ours. */
  otherItemIds: Schema.Array(ItemId),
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
      ...WrongItem.fields,
      /** When we last said that they got it. */
      announcedAt: Schema.NullOr(Timestamp),
    }),
  ),
  /** How many activities say that they got these. */
  falseActivities: Schema.Finite,
});
export interface DiscrepancyDetails extends Schema.Schema.Type<
  typeof DiscrepancyDetails
> {}

export const Reconciled = Schema.Struct({
  itemsRemoved: Schema.Finite,
  activitiesRemoved: Schema.Finite,
});
export interface Reconciled extends Schema.Schema.Type<typeof Reconciled> {}

/** A part of the key that it is saved under, and that can't be long. */
const accountId = AccountId.check(Schema.isMaxLength(100));

/** The one that the admin saw. A later sync can save another one. */
const seen = { accountId, detectedAt: Schema.String };

export class DiscrepanciesApi extends HttpApiGroup.make("discrepancies")
  .add(
    /** Newest first, of the first hundred. */
    HttpApiEndpoint.get("list", "/", {
      success: Schema.Array(ListedDiscrepancy),
    }),
    /** Null when there is none. */
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ accountId }),
      success: Schema.NullOr(DiscrepancyDetails),
    }),
    /** Takes away what isn't in their log, and what we said about it. */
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
