import type { Profile } from "@runeprofile/contract/site/profiles";
import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
  type CollectionLogTab,
} from "@runeprofile/runescape";

export interface OwnedItem {
  readonly quantity: number;
  /** Only known for items obtained while the player was tracked. */
  readonly obtainedAt: string | undefined;
}

export type OwnedItems = ReadonlyMap<number, OwnedItem>;

export interface Progress {
  readonly obtained: number;
  readonly total: number;
}

// The API uses the same numbers to leave imports out of the activities
// (apps/api/src/lib/activity-log/check-activity-events.ts).
const IMPORT_MAX_OWNED_BEFORE = 10;
const IMPORT_MIN_SIZE = 10;

/**
 * When whole logs were imported at once, rather than obtained. Items of one
 * sync share their `createdAt`, and a sync is an import when it is large and the
 * player had next to nothing before it.
 */
const importTimes = (items: Profile["items"]): ReadonlySet<string> => {
  const sizes = new Map<string, number>();
  for (const { createdAt } of items) {
    if (createdAt) sizes.set(createdAt, (sizes.get(createdAt) ?? 0) + 1);
  }

  const imports = new Set<string>();
  let owned = 0;
  for (const createdAt of Array.from(sizes.keys()).sort()) {
    const size = sizes.get(createdAt) ?? 0;
    if (owned < IMPORT_MAX_OWNED_BEFORE && size > IMPORT_MIN_SIZE) {
      imports.add(createdAt);
    }
    owned += size;
  }
  return imports;
};

/** The items a player actually has, by id. */
export const ownedItems = (items: Profile["items"]): OwnedItems => {
  const imports = importTimes(items);
  return new Map(
    items
      .filter(({ quantity }) => quantity > 0)
      .map(({ id, quantity, createdAt }) => [
        id,
        {
          quantity,
          obtainedAt:
            createdAt && !imports.has(createdAt) ? createdAt : undefined,
        },
      ]),
  );
};

const countOwned = (
  ids: ReadonlyArray<number>,
  owned: OwnedItems,
): Progress => ({
  obtained: ids.filter((id) => owned.has(id)).length,
  total: ids.length,
});

export const pageProgress = (page: CollectionLogPage, owned: OwnedItems) =>
  countOwned(page.items, owned);

/** Progress over the whole log, counting items on several pages once. */
export const logProgress = (owned: OwnedItems) =>
  countOwned(COLLECTION_LOG_ITEM_IDS, owned);

export const progressClass = ({ obtained, total }: Progress) => {
  if (obtained === 0) return "text-osrs-red";
  return obtained === total ? "text-osrs-green" : undefined;
};

export interface LogPage {
  readonly tab: CollectionLogTab;
  readonly page: CollectionLogPage;
}

const PAGES: ReadonlyArray<LogPage> = COLLECTION_LOG_TABS.flatMap((tab) =>
  tab.pages.map((page) => ({ tab, page })),
);

/** A page by its name in lowercase, or the first page of the log. */
export const findPage = (name: string): LogPage | undefined =>
  PAGES.find(({ page }) => page.name.toLowerCase() === name.toLowerCase()) ??
  PAGES[0];

const RANKS = [
  { name: "gilded", slots: 1400 },
  { name: "dragon", slots: 1200 },
  { name: "rune", slots: 1100 },
  { name: "adamant", slots: 1000 },
  { name: "mithril", slots: 900 },
  { name: "black", slots: 700 },
  { name: "steel", slots: 500 },
  { name: "iron", slots: 300 },
];

/** The rank the game gives for this many items. */
export const rankOf = ({ obtained }: Progress) =>
  RANKS.find(({ slots }) => obtained >= slots)?.name ?? "bronze";
