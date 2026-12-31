import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { actionButton } from "../components/action-button.ts";
import { ItemId } from "../items/items-api.ts";
import { Dismiss, Reconcile, RemoveDifferentItems } from "./queries.ts";
import { reconciledText } from "./reconciled-text.ts";

const seen = {
  accountId: AccountId,
  detectedAt: Schema.String,
  username: Schema.String,
};

export const ReconcileButton = actionButton({
  name: "ReconcileButton",
  props: Schema.Struct({
    ...seen,
    toRemove: Schema.Finite,
    toChange: Schema.Finite,
    falseActivities: Schema.Finite,
    /** All of it comes from an old bug of ours. */
    isKnownBug: Schema.Boolean,
  }),
  variant: ({ isKnownBug }) => (isKnownBug ? "primary" : "danger"),
  label: () => "Take over the game's items",
  ask: ({ falseActivities, isKnownBug, toChange, toRemove, username }) => ({
    title: `Give ${username} the items that the game says?`,
    description: `Deletes ${toRemove} items and ${falseActivities} activities, and changes ${toChange} quantities. This can't be undone.`,
    isDangerous: !isKnownBug,
  }),
  run: ({ accountId, detectedAt }) =>
    Reconcile.make({ payload: { accountId, detectedAt } }),
  done: ({ username }, reconciled) =>
    `Fixed ${username}: ${reconciledText(reconciled)}`,
});

export const DismissButton = actionButton({
  name: "DismissButton",
  props: Schema.Struct(seen),
  label: () => "Ignore",
  run: ({ accountId, detectedAt }) =>
    Dismiss.make({ payload: { accountId, detectedAt } }),
  done: ({ username }) =>
    `Ignored ${username}, until a sync finds a difference again`,
});

export const RemoveDifferentItemsButton = actionButton({
  name: "RemoveDifferentItemsButton",
  props: Schema.Struct({
    ...seen,
    itemIds: Schema.NonEmptyArray(ItemId),
  }),
  variant: "danger",
  label: ({ itemIds }) => `Only delete the ${itemIds.length} selected`,
  ask: ({ itemIds, username }) => ({
    title: `Delete ${itemIds.length} items of ${username}?`,
    description:
      "Also deletes the activities that say they got them. This can't be undone.",
    isDangerous: true,
  }),
  run: ({ accountId, detectedAt, itemIds }) =>
    RemoveDifferentItems.make({ payload: { accountId, detectedAt, itemIds } }),
  done: ({ username }, reconciled) =>
    `${username}: ${reconciledText(reconciled)}`,
});
