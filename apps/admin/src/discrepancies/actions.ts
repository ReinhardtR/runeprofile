import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";
import { plural } from "@runeprofile/ui/numbers";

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
    itemCount: Schema.Finite,
    falseActivities: Schema.Finite,
    /** All of it comes from an old bug of ours. */
    isKnownBug: Schema.Boolean,
  }),
  variant: ({ isKnownBug }) => (isKnownBug ? "primary" : "danger"),
  label: () => "Use the game's items",
  ask: ({ falseActivities, itemCount, username }) => ({
    title: `Use the game's items for ${username}?`,
    description: `What happens: ${reconciledText({
      itemsRemoved: itemCount,
      activitiesRemoved: falseActivities,
    })}. This can't be undone.`,
    isDangerous: true,
  }),
  run: ({ accountId, detectedAt }) =>
    Reconcile.make({ payload: { accountId, detectedAt } }),
  done: ({ username }, reconciled) =>
    `Used the game's items for ${username}: ${reconciledText(reconciled)}`,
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
  label: ({ itemIds }) => `Delete ${plural(itemIds.length, "item")}`,
  fullLabel: ({ itemIds, username }) =>
    `Delete ${plural(itemIds.length, "item")} of ${username}`,
  ask: ({ itemIds, username }) => ({
    title: `Delete ${plural(itemIds.length, "item")} of ${username}?`,
    description:
      "Also deletes the activities that say they got them. Their next full log takes away every other item that isn't in it. This can't be undone.",
    isDangerous: true,
  }),
  run: ({ accountId, detectedAt, itemIds }) =>
    RemoveDifferentItems.make({ payload: { accountId, detectedAt, itemIds } }),
  done: ({ itemIds, username }, { activitiesRemoved }) =>
    `Deleted ${plural(itemIds.length, "item")} of ${username}${activitiesRemoved > 0 ? `, and ${plural(activitiesRemoved, "activity", "activities")} about that` : ""}`,
});
