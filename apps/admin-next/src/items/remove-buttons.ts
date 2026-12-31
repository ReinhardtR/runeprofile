import { Schema } from "effect";

import { AccountId } from "@runeprofile/domain/account";

import { actionButton } from "../components/action-button.ts";
import { ItemId } from "./items-api.ts";
import { ClearItems, RemoveItems } from "./queries.ts";

const description =
  "The activities about them stay. A full sync brings back what they have in the game. This can't be undone.";

const count = (items: number) => `${items} ${items === 1 ? "item" : "items"}`;

export const RemoveItemsButton = actionButton({
  name: "RemoveItemsButton",
  props: Schema.Struct({
    accountId: AccountId,
    itemIds: Schema.NonEmptyArray(ItemId),
  }),
  variant: "danger",
  label: ({ itemIds }) => `Delete ${count(itemIds.length)}`,
  ask: ({ itemIds }) => ({
    title: `Delete ${count(itemIds.length)}?`,
    description,
    isDangerous: true,
  }),
  run: (payload) => RemoveItems.make({ payload }),
  done: ({ itemIds }) => `Deleted ${count(itemIds.length)}`,
});

export const ClearItemsButton = actionButton({
  name: "ClearItemsButton",
  props: Schema.Struct({ accountId: AccountId, count: Schema.Finite }),
  variant: "ghost",
  label: () => "Delete all",
  ask: (props) => ({
    title: `Delete all ${count(props.count)}?`,
    description,
    isDangerous: true,
  }),
  run: ({ accountId }) => ClearItems.make({ payload: { accountId } }),
  done: (props) => `Deleted all ${count(props.count)}`,
});
