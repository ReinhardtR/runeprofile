import { Array } from "effect";

import type { LoggedItems } from "@runeprofile/contract/site/profiles";
import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
} from "@runeprofile/runescape/collection-log";
import { getItemDropRates } from "@runeprofile/runescape/drop-luck";

import { ALL, type Series } from "./series.ts";

export interface NewSlot {
  readonly itemId: number;
  readonly day: number;
  readonly name: string;
  readonly page: string;
  readonly oneIn: number | undefined;
}

export interface LogPage {
  readonly name: string;
  /** Its rarest item. */
  readonly itemId: number;
  readonly total: number;
  readonly missing: ReadonlyArray<number>;
  /** The day of the last item, when nothing is missing. */
  readonly finished?: LoggedOn | undefined;
}

interface LoggedOn {
  readonly day: number;
  readonly isOld: boolean;
}
type LoggedDays = ReadonlyMap<number, LoggedOn>;

const SECTIONS = COLLECTION_LOG_TABS.map(({ name, pages }) => ({
  name,
  items: new Set(pages.flatMap((page) => page.items)),
}));

const PAGES = COLLECTION_LOG_TABS.flatMap(({ pages }) => pages);

/** The first page an item is on. */
const PAGE_NAMES = new Map(
  PAGES.flatMap((page) =>
    page.items.map((id) => [id, page.name] as const),
  ).reverse(),
);

/** At its best source. Nothing for what is always given. */
export const rarityOf = (itemId: number) => {
  const sources = getItemDropRates(itemId)?.sources ?? [];
  const oneIn = Math.min(
    ...sources.map((source) => source.oneIn / (source.rolls ?? 1)),
  );
  return Number.isFinite(oneIn) && oneIn > 1 ? Math.round(oneIn) : undefined;
};

export const byRarity = (
  a: { readonly oneIn: number | undefined },
  b: { readonly oneIn: number | undefined },
) => (b.oneIn ?? 0) - (a.oneIn ?? 0);

export const isInSection = ({ itemId }: NewSlot, section: string) =>
  section === ALL ||
  !!SECTIONS.find(({ name }) => name === section)?.items.has(itemId);

const toLogPage = (
  page: { readonly name: string; readonly items: ReadonlyArray<number> },
  loggedOn: LoggedDays,
): LogPage => {
  const items = Array.dedupe(page.items);
  const missing = items.filter((id) => !loggedOn.has(id));
  const rarity = (id: number) => rarityOf(id) ?? 0;
  return {
    name: page.name,
    itemId: items.reduce((best, id) => (rarity(id) > rarity(best) ? id : best)),
    total: items.length,
    missing,
    finished:
      missing.length > 0
        ? undefined
        : items
            .flatMap((id) => loggedOn.get(id) ?? [])
            .reduce((last, next) => (next.day > last.day ? next : last)),
  };
};

const countByDay = (items: ReadonlyArray<LoggedOn>) =>
  [...Map.groupBy(items, ({ day }) => day)].map(
    ([day, items]) => [day, items.length] as const,
  );

/** What the page shows of the collection log. */
export const toLog = (days: ReadonlyArray<LoggedItems>) => {
  const loggedOn: LoggedDays = new Map(
    days.flatMap(({ day, isOld, itemIds }) =>
      itemIds
        .filter((id) => PAGE_NAMES.has(id))
        .map((id) => [id, { day, isOld }] as const),
    ),
  );
  const logged = [...loggedOn]
    .map(([itemId, item]) => ({ itemId, ...item }))
    .sort((a, b) => a.day - b.day);

  const toSeries = (
    own: ReadonlyArray<LoggedOn>,
    options: Pick<Series, "id" | "label" | "max">,
  ): Series => ({
    ...options,
    kind: "log",
    total: own.length,
    gains: countByDay(own.filter(({ isOld }) => !isOld)),
    backlog: countByDay(own.filter(({ isOld }) => isOld)),
    since: logged[0]?.day ?? null,
  });

  return {
    all: toSeries(logged, {
      id: ALL,
      label: "Collection log",
      max: COLLECTION_LOG_ITEM_IDS.length,
    }),
    sections: SECTIONS.map(({ name, items }) =>
      toSeries(
        logged.filter(({ itemId }) => items.has(itemId)),
        { id: name, label: name, max: items.size },
      ),
    ),
    newSlots: logged
      .filter(({ isOld }) => !isOld)
      .map(({ itemId, day }): NewSlot => ({
        itemId,
        day,
        name: COLLECTION_LOG_ITEMS[itemId] ?? "Unknown item",
        page: PAGE_NAMES.get(itemId) ?? "",
        oneIn: rarityOf(itemId),
      }))
      .reverse(),
    pages: PAGES.map((page) => toLogPage(page, loggedOn)),
  };
};
export type ProgressLog = ReturnType<typeof toLog>;
