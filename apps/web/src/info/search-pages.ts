import type { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

type Tabs = typeof COLLECTION_LOG_TABS;

/** The pages of the collection log with the query in their name or an alias. */
export const searchPages = (tabs: Tabs, query: string): Tabs => {
  const wanted = query.toLowerCase().trim();
  return tabs
    .map((tab) => ({
      ...tab,
      pages: tab.pages.filter(({ name, aliases = [] }) =>
        [name, ...aliases].some((text) => text.toLowerCase().includes(wanted)),
      ),
    }))
    .filter(({ pages }) => pages.length > 0);
};
