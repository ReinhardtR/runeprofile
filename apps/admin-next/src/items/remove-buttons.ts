import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { actionButton } from "../components/action-button.ts";
import { ItemId } from "./items-api.ts";
import { ClearItems, RemoveItems } from "./queries.ts";

const description = "This can't be undone.";

export const RemoveItemsButton = actionButton({
  name: "RemoveItemsButton",
  props: Schema.Struct({
    accountId: AccountId,
    itemIds: Schema.NonEmptyArray(ItemId),
  }),
  label: ({ itemIds }) => `Delete ${itemIds.length}`,
  ask: ({ itemIds }) => ({
    title: `Delete ${itemIds.length} items?`,
    description,
    isDangerous: true,
  }),
  run: (payload) => RemoveItems.make({ payload }),
  done: ({ itemIds }) => `Deleted ${itemIds.length} items`,
});

export const ClearItemsButton = actionButton({
  name: "ClearItemsButton",
  props: Schema.Struct({ accountId: AccountId, count: Schema.Finite }),
  label: () => "Delete all",
  isDisabled: ({ count }) => count === 0,
  ask: ({ count }) => ({
    title: `Delete all ${count} items?`,
    description,
    isDangerous: true,
  }),
  run: ({ accountId }) => ClearItems.make({ payload: { accountId } }),
  done: () => "Deleted all items",
});
