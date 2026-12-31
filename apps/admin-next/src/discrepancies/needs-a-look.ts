import { itemName } from "../items/item-name.ts";
import type { DiscrepancyDetails } from "./discrepancies-api.ts";

/** An old bug gave players items that they didn't have. */
const WRONG_ITEMS = new Set([
  "Ancient page",
  "Castlewars cloak",
  "Castlewars hood",
  "Chompy bird hat",
  "Decorative armour",
  "Decorative boots",
  "Decorative full helm",
  "Decorative helm",
  "Decorative shield",
  "Decorative sword",
  "Graceful boots",
  "Graceful cape",
  "Graceful gloves",
  "Graceful hood",
  "Graceful legs",
  "Graceful top",
  "Medallion fragment",
  "Mysterious page",
  "Pirate's hook",
  "Rum",
]);

/** As was everything that was announced in this time. */
const WRONG_FROM = "2025-10-14 00:00:00";
const WRONG_UNTIL = "2025-11-14 00:00:00";

const MAX_NAMED = 3;

const isKnownBug = ({
  announcedAt,
  itemId,
}: DiscrepancyDetails["items"][number]) =>
  WRONG_ITEMS.has(itemName(itemId)) ||
  announcedAt === null ||
  (announcedAt >= WRONG_FROM && announcedAt < WRONG_UNTIL);

/** Why someone has to decide about it. Null when it is an old bug of ours. */
export const needsALook = ({ items }: DiscrepancyDetails): string | null => {
  if (items.length === 0) return "There are no items in it.";
  const others = items.filter((item) => !isKnownBug(item));
  if (others.length === 0) return null;
  const names = others
    .slice(0, MAX_NAMED)
    .map(({ itemId }) => itemName(itemId))
    .join(", ");
  const more = others.length - MAX_NAMED;
  return `Not the old bug: ${names}${more > 0 ? ` and ${more} more` : ""}.`;
};
