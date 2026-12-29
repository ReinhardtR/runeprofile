import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
  type CollectionLogTab,
} from "@runeprofile/runescape";

import {
  type BossRecords,
  resolvePageCounters,
  resolvePersonalBests,
} from "~/lib/boss-records/boss-records";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** Formats the parts of one player's collection log. */
export function collectionLogFormatter(
  itemRows: { id: number; quantity: number }[],
  records: BossRecords | null,
) {
  const quantities = new Map(itemRows.map((i) => [i.id, i.quantity]));
  const isObtained = (id: number) => (quantities.get(id) ?? 0) > 0;

  // The stored overall time of a boss can lag behind its times per team size.
  // This takes the fastest, so both endpoints with personal bests agree.
  const bestKey = (page: string, label: string) => `${page}\n${label}`;
  const bests = new Map(
    resolvePersonalBests(records).map((best) => [
      bestKey(best.page, best.label),
      best.seconds,
    ]),
  );

  const formatPage = (page: CollectionLogPage) => ({
    name: page.name,
    obtained: page.items.filter(isObtained).length,
    total: page.items.length,
    counters: resolvePageCounters(
      { counters: page.counters?.filter((counter) => !counter.extra) },
      records,
    ).map(({ label, type, value }) => ({
      label,
      type,
      value:
        type === "pb" ? (bests.get(bestKey(page.name, label)) ?? null) : value,
    })),
    items: page.items.map((id) => ({
      id,
      name: COLLECTION_LOG_ITEMS[id] ?? "Unknown",
      quantity: quantities.get(id) ?? 0,
    })),
  });

  const formatTab = (tab: CollectionLogTab) => {
    const pages = tab.pages.map(formatPage);
    return {
      name: tab.name,
      obtained: sum(pages.map((page) => page.obtained)),
      total: sum(pages.map((page) => page.total)),
      pages,
    };
  };

  const formatAll = () => ({
    // Counted per item, because an item can be on more than one page.
    obtained: COLLECTION_LOG_ITEM_IDS.filter(isObtained).length,
    total: COLLECTION_LOG_ITEM_IDS.length,
    tabs: COLLECTION_LOG_TABS.map(formatTab),
  });

  return { formatPage, formatTab, formatAll };
}
