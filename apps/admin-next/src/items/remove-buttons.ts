import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";
import { plural } from "@runeprofile/ui/numbers";

import { actionButton } from "../components/action-button.ts";
import { ItemId } from "./items-api.ts";
import { ClearItems, RemoveItems } from "./queries.ts";

const description =
  "The activities about them stay. What they have in the game comes back with their next full log, and isn't posted as new. That log takes away every other item that isn't in it. This can't be undone.";

export const RemoveItemsButton = actionButton({
  name: "RemoveItemsButton",
  props: Schema.Struct({
    accountId: AccountId,
    itemIds: Schema.NonEmptyArray(ItemId),
  }),
  variant: "danger",
  label: ({ itemIds }) => `Delete ${plural(itemIds.length, "item")}`,
  ask: ({ itemIds }) => ({
    title: `Delete ${plural(itemIds.length, "item")}?`,
    description,
    isDangerous: true,
  }),
  run: (payload) => RemoveItems.make({ payload }),
  done: ({ itemIds }) => `Deleted ${plural(itemIds.length, "item")}`,
});

export const ClearItemsButton = actionButton({
  name: "ClearItemsButton",
  props: Schema.Struct({ accountId: AccountId, count: Schema.Finite }),
  variant: "quietDanger",
  label: () => "Delete all",
  ask: (props) => ({
    title: `Delete all ${plural(props.count, "item")}?`,
    description,
    isDangerous: true,
  }),
  run: ({ accountId }) => ClearItems.make({ payload: { accountId } }),
  done: (props) => `Deleted all ${plural(props.count, "item")}`,
});
