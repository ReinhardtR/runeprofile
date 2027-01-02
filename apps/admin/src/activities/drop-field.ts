import { TRACKED_ITEM_NAMES } from "@runeprofile/runescape/loot-sources";
import { pickField } from "@runeprofile/ui/pick-field";

import { itemPicture } from "../components/item-icon.ts";

/** Anything with a price can drop. There are far more of them than in the log. */
export const DropField = pickField({
  name: "DropField",
  items: Object.entries(TRACKED_ITEM_NAMES).map(([value, label]) => ({
    value,
    label,
  })),
  iconOf: itemPicture,
});
