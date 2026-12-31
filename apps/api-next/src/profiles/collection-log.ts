import { Array, Option } from "effect";

import type * as Site from "@runeprofile/contract/site/profiles";
import {
  type BossRecords,
  countersOf,
  personalBestsOf,
} from "@runeprofile/domain/boss-records";
import { itemNameOf } from "@runeprofile/domain/item-names";
import { itemsOf } from "@runeprofile/domain/player-state";
import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
  type CollectionLogTab,
  getLogCounters,
} from "@runeprofile/runescape/collection-log";

import type { SavedItems } from "./player-sql.ts";

interface SavedLog {
  readonly items: SavedItems;
  readonly records: BossRecords;
}

const quantitiesOf = (items: SavedItems) => {
  const quantities = new Map(
    itemsOf(items).map(({ id, quantity }) => [id, quantity]),
  );
  return (id: number) => quantities.get(id) ?? 0;
};

/** How many different items someone has. */
export const countObtained = (items: SavedItems) => {
  const quantityOf = quantitiesOf(items);
  return COLLECTION_LOG_ITEM_IDS.filter((id) => quantityOf(id) > 0).length;
};

/* ---------- for the plugin ---------- */

/**
 * As a player types it in the chat: without capitals, accents, apostrophes or
 * other punctuation.
 */
const normalize = (name: string) =>
  name
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const PAGES = new Map(
  COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).flatMap((page) =>
    [page.name, ...(page.aliases ?? [])].map((name) => [normalize(name), page]),
  ),
);

export const findPageByChatName = (name: string) =>
  Option.fromUndefinedOr(PAGES.get(normalize(name)));

export const fillPage = (
  page: CollectionLogPage,
  { items, records }: SavedLog,
): Site.CollectionLogPage => {
  const quantityOf = quantitiesOf(items);
  return {
    name: page.name,
    items: page.items.map((id) => ({ id, quantity: quantityOf(id) })),
    counters: countersOf(page, records),
    logCounters: countersOf({ counters: getLogCounters(page) }, records),
  };
};

/* ---------- for the public API ---------- */

/** Finds a tab or a page of one. */
export const findByName = <A extends { readonly name: string }>(
  all: ReadonlyArray<A>,
  name: string,
) =>
  Array.findFirst(all, (one) => one.name.toLowerCase() === name.toLowerCase());

/** Someone's log, and each part of it. */
export const publicLogOf = ({ items, records }: SavedLog) => {
  const quantityOf = quantitiesOf(items);
  const countOf = (ids: ReadonlyArray<number>) => ({
    obtained: ids.filter((id) => quantityOf(id) > 0).length,
    total: ids.length,
  });
  const bests = personalBestsOf(records);

  const page = ({ name, items: ids, counters = [] }: CollectionLogPage) => ({
    name,
    ...countOf(ids),
    counters: countersOf(
      { counters: counters.filter(({ extra }) => !extra) },
      records,
    ).map(({ label, type, value }) => ({
      label,
      type,
      value:
        type === "kc"
          ? value
          : (bests.find((best) => best.page === name && best.label === label)
              ?.seconds ?? null),
    })),
    items: ids.map((id) => ({
      id,
      name: itemNameOf(id) ?? "Unknown",
      quantity: quantityOf(id),
    })),
  });

  const tab = ({ name, pages }: CollectionLogTab) => ({
    name,
    ...countOf(pages.flatMap(({ items }) => items)),
    pages: pages.map(page),
  });

  return {
    page,
    tab,
    all: () => ({
      // An item can be on more than one page.
      ...countOf(COLLECTION_LOG_ITEM_IDS),
      tabs: COLLECTION_LOG_TABS.map(tab),
    }),
  };
};
