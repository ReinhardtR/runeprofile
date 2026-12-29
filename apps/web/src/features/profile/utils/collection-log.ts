import {
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  CollectionLogPage,
  CollectionLogTab,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";

export type OwnedItem = { quantity: number; obtainedAt?: string };

// Kept in sync with checkNewItemObtainedEvents in the API
// (apps/api/src/lib/activity-log/check-activity-events.ts): a sync batch is a
// "late clog init" — items imported wholesale rather than genuinely obtained —
// only when the profile had almost no items before it AND the batch itself is
// large. Both sides must use the same values so the displayed obtained dates
// match the activities the server actually recorded.
const LATE_CLOG_INIT_MIN_CURRENT_THRESHOLD = 10;
const LATE_CLOG_INIT_MAX_NEW_THRESHOLD = 10;

// Returns the timestamps of bulk collection log imports. A bulk sync writes
// every item in one transaction, so each distinct `createdAt` is one sync
// batch. Walking batches oldest-first reconstructs the API's per-update view
// (currentItems.length / itemUpdates.length) and flags a batch as an import
// only when the profile was near-empty before it — so a large catch-up sync on
// an established account is still treated as genuine obtains, not an import.
function getBulkImportTimestamps(items: Profile["items"]) {
  const batchSizeByCreatedAt = new Map<string, number>();
  for (const item of items) {
    if (!item.createdAt) continue;
    batchSizeByCreatedAt.set(
      item.createdAt,
      (batchSizeByCreatedAt.get(item.createdAt) ?? 0) + 1,
    );
  }

  const batches = [...batchSizeByCreatedAt.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  const bulkImportTimestamps = new Set<string>();
  let currentItemCount = 0;
  for (const [createdAt, batchSize] of batches) {
    const isLateClogInit =
      currentItemCount < LATE_CLOG_INIT_MIN_CURRENT_THRESHOLD &&
      batchSize > LATE_CLOG_INIT_MAX_NEW_THRESHOLD;
    if (isLateClogInit) {
      bulkImportTimestamps.add(createdAt);
    }
    currentItemCount += batchSize;
  }

  return bulkImportTimestamps;
}

/**
 * The items a player actually has, by id. `obtainedAt` is only set for items
 * that were genuinely obtained while tracked, not imported in bulk, and only
 * when `withDates` is on: a group's merged items have no single date.
 */
export function getOwnedItems(
  items: Profile["items"],
  { withDates }: { withDates: boolean },
): Map<number, OwnedItem> {
  const imports = withDates ? getBulkImportTimestamps(items) : null;
  const owned = new Map<number, OwnedItem>();
  for (const { id, quantity, createdAt } of items) {
    if (quantity <= 0) continue;
    const isGenuineObtain = !!createdAt && !!imports && !imports.has(createdAt);
    owned.set(id, {
      quantity,
      obtainedAt: isGenuineObtain ? createdAt : undefined,
    });
  }
  return owned;
}

export type Progress = { obtained: number; total: number };

function countOwned(
  ids: readonly number[],
  owned: ReadonlyMap<number, unknown>,
): Progress {
  return {
    obtained: ids.filter((id) => owned.has(id)).length,
    total: ids.length,
  };
}

export const getPageProgress = (
  page: CollectionLogPage,
  owned: ReadonlyMap<number, unknown>,
) => countOwned(page.items, owned);

/** Progress over the whole log, counting items on several pages once. */
export function getCollectionLogProgress(items: Profile["items"]): Progress {
  return countOwned(
    COLLECTION_LOG_ITEM_IDS,
    getOwnedItems(items, { withDates: false }),
  );
}

export function getProgressClass({ obtained, total }: Progress) {
  if (obtained === 0) return "text-osrs-red";
  return obtained === total ? "text-osrs-green" : undefined;
}

/** Finds a page and the tab it is on by name, or the first page of the log. */
export function findCollectionLogPage(name: string): {
  tab: CollectionLogTab;
  page: CollectionLogPage;
} {
  for (const tab of COLLECTION_LOG_TABS) {
    const page = tab.pages.find(
      (p) => p.name.toLowerCase() === name.toLowerCase(),
    );
    if (page) return { tab, page };
  }
  const tab = COLLECTION_LOG_TABS[0];
  return { tab, page: tab.pages[0] };
}
