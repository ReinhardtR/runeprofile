import { someOf } from "../components/some-of.ts";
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

const isKnownBug = ({
  announcedAt,
  itemId,
}: DiscrepancyDetails["items"][number]) =>
  WRONG_ITEMS.has(itemName(itemId)) ||
  announcedAt === null ||
  (announcedAt >= WRONG_FROM && announcedAt < WRONG_UNTIL);

/** What isn't there because of an old bug of ours, so someone has to look. */
export const othersOf = (
  items: DiscrepancyDetails["items"],
): ReadonlyArray<number> =>
  items.filter((item) => !isKnownBug(item)).map(({ itemId }) => itemId);

/** Why someone has to decide about it. Null when it is an old bug of ours. */
export const needsALook = ({ items }: DiscrepancyDetails): string | null => {
  const others = othersOf(items);
  return others.length === 0
    ? null
    : `Not the old bug: ${someOf(others.map(itemName))}.`;
};
