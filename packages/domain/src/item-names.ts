import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { TRACKED_ITEM_NAMES } from "@runeprofile/runescape/loot-sources";

export const itemNameOf = (itemId: number): string | undefined =>
  COLLECTION_LOG_ITEMS[itemId];

/** For next to an item's id. Without a key when we don't know the name. */
export const itemNameField = (itemName: string | undefined) =>
  itemName === undefined ? {} : { itemName };

/** Any priced item can drop, so this list is much longer than the log's. */
export const droppedItemNameOf = (itemId: number): string | undefined =>
  TRACKED_ITEM_NAMES[itemId] ?? itemNameOf(itemId);
