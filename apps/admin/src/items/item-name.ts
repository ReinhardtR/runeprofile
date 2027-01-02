import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape";

export const itemName = (itemId: number): string =>
  COLLECTION_LOG_ITEMS[itemId] ?? "Unknown item";
