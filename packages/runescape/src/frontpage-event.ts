export type FrontpageEvent = {
  name: string;
  // What the Collection Log board races to complete, in display order.
  clogItemIds: number[];
  // The raid's unique drops, in display order. The Purples board ranks by
  // the total collected. While empty the event runs in teaser mode, so
  // filling them in at launch is what flips it live.
  purpleItemIds: number[];
  // ISO timestamp for the teaser countdown; null hides it.
  launchesAt: string | null;
};

// The themed event the frontpage hero shows, or null for the default hero.
//
// Its leaderboards need an index with these items, first the clog items and then
// the purples that aren't in there yet. Create it by hand before the event goes
// live, and drop the one of the event before:
//
// create index concurrently player_items_fractured_archive_index on player_items (account_id) where ids && '{34646,34717,34681,34727,34719,34679}';
export const FRONTPAGE_EVENT: FrontpageEvent | null = {
  name: "The Fractured Archive",
  // Orion and the purples.
  clogItemIds: [34646, 34717, 34681, 34727, 34719, 34679],
  // Obligator, Ascension crossbows, Zorya's tome, Rondache, Horn of Bran.
  purpleItemIds: [34717, 34681, 34727, 34719, 34679],
  launchesAt: "2026-10-20T11:00:00Z",
};

// Their names, so the front page doesn't load the list of every item for them.
export const FRONTPAGE_EVENT_ITEM_NAMES: Record<number, string> = {
  34646: "Orion",
  34679: "Horn of Bran",
  34681: "Ascension crossbows",
  34717: "Obligator (uncharged)",
  34719: "Rondache",
  34727: "Zorya's tome (uncharged)",
};

export function isFrontpageEventLive(event: FrontpageEvent): boolean {
  return event.purpleItemIds.length > 0;
}
