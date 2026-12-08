import { and, eq, inArray } from "drizzle-orm";

import { Database, accounts, lower } from "@runeprofile/db";
import {
  COLLECTION_LOG_TABS,
  CollectionLogPage,
  getLogCounters,
} from "@runeprofile/runescape";

import {
  getBossRecords,
  resolvePageCounters,
} from "~/lib/boss-records/boss-records";
import {
  RuneProfileAccountNotFoundError,
  RuneProfileClogPageNotFoundError,
  RuneProfileError,
} from "~/lib/errors";

/**
 * Makes a page name or alias comparable to what a player types in chat:
 * lowercase, ligatures and accents spelled out in ASCII ("Ræun" -> "raeun"),
 * apostrophes dropped ("Kree'arra" -> "kreearra") and other punctuation such
 * as "(Rare)" treated as spaces.
 */
export function normalizePageName(name: string): string {
  return name
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const PAGES_BY_NAME = new Map<string, CollectionLogPage>();
for (const page of COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)) {
  for (const name of [page.name, ...(page.aliases ?? [])]) {
    const key = normalizePageName(name);
    // Keys are unique across pages (see the test); keep the first just in case.
    if (!PAGES_BY_NAME.has(key)) PAGES_BY_NAME.set(key, page);
  }
}

export function findCollectionLogPage(
  pageName: string,
): CollectionLogPage | undefined {
  return PAGES_BY_NAME.get(normalizePageName(pageName));
}

export async function getCollectionLogPage(
  db: Database,
  username: string,
  pageName: string,
) {
  const page = findCollectionLogPage(pageName);

  if (!page) {
    throw RuneProfileClogPageNotFoundError;
  }

  const account = await db.query.accounts.findFirst({
    where: eq(lower(accounts.username), username.toLowerCase()),
    columns: { id: true },
  });

  if (!account) {
    throw new RuneProfileError(
      RuneProfileAccountNotFoundError.status,
      RuneProfileAccountNotFoundError.code,
      RuneProfileAccountNotFoundError.message +
        " Click RuneProfile button in the Collection Log window - A guide can be found on the website.",
    );
  }

  const [itemsObtainedChunks, { counters, logCounters }] = await Promise.all([
    db.query.items.findMany({
      where: (items) =>
        and(eq(items.accountId, account.id), inArray(items.id, page.items)),
      columns: {
        id: true,
        quantity: true,
      },
    }),
    // Kill counts are extra: a failure here must not take the page down.
    getPageCounters(db, account, page).catch((err) => {
      console.error("Failed to resolve collection log counters:", err);
      return { counters: [], logCounters: [] };
    }),
  ]);

  const itemsObtained = itemsObtainedChunks.flat();

  return {
    name: page.name,
    items: page.items.map((itemId) => ({
      id: itemId,
      quantity: itemsObtained.find((i) => i.id === itemId)?.quantity || 0,
    })),
    counters,
    // The plugin's !log reply: our chosen kill counts and order, not the page's
    logCounters,
  };
}

// Only what the plugin uploaded: no hiscores lookup, so !log stays fast and cheap.
async function getPageCounters(
  db: Database,
  account: { id: string },
  page: (typeof COLLECTION_LOG_TABS)[number]["pages"][number],
) {
  if (!page.counters?.length) return { counters: [], logCounters: [] };

  const records = await getBossRecords(db, account.id);
  const counters = resolvePageCounters(page, records);
  const logCounters = getLogCounters(page).map(
    (counter) => counters[page.counters!.indexOf(counter)]!,
  );
  return { counters, logCounters };
}
