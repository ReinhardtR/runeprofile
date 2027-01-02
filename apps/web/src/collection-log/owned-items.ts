import { Predicate } from "effect";

import type { Profile } from "@runeprofile/contract/site/profiles";
import { isLogOpened } from "@runeprofile/domain/opened-log";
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

/** When the log was opened for the first time, not when its items came in. */
const openedAt = (items: Profile["items"]): ReadonlySet<string> => {
  const sizes = new Map<string, number>();
  for (const { createdAt } of items) {
    if (createdAt) sizes.set(createdAt, (sizes.get(createdAt) ?? 0) + 1);
  }

  const opened = new Set<string>();
  let itemsBefore = 0;
  for (const createdAt of Array.from(sizes.keys()).sort()) {
    const newItems = sizes.get(createdAt) ?? 0;
    if (isLogOpened({ itemsBefore, newItems })) opened.add(createdAt);
    itemsBefore += newItems;
  }
  return opened;
};

/** The items a player actually has, by id. */
export const ownedItems = (items: Profile["items"]): OwnedItems => {
  const opened = openedAt(items);
  return new Map(
    items
      .filter(({ quantity }) => quantity > 0)
      .map(({ id, quantity, createdAt }) => [
        id,
        {
          quantity,
          obtainedAt:
            createdAt && !opened.has(createdAt) ? createdAt : undefined,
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

const pageNamed = (name: string | null | undefined) =>
  PAGES.find(({ page }) => page.name.toLowerCase() === name?.toLowerCase());

/** The first of these names that is a page, or else the first page of the log. */
export const findPage = (
  ...names: ReadonlyArray<string | null | undefined>
): LogPage | undefined =>
  names.map(pageNamed).find(Predicate.isNotUndefined) ?? PAGES[0];
