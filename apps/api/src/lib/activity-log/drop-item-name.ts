import {
  ActivityEvent,
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  TRACKED_ITEM_NAMES,
} from "@runeprofile/runescape";

/**
 * The item behind a valuable drop. Named here because any priced item can drop,
 * and the full list of names is too big to ship to the browser.
 */
export function getDropItemName({ type, data }: ActivityEvent) {
  if (type !== ActivityEventType.VALUABLE_DROP) return undefined;
  return TRACKED_ITEM_NAMES[data.itemId] ?? COLLECTION_LOG_ITEMS[data.itemId];
}
