"use server";

import { changeItems, removeAllItems } from "@/lib/change-items";
import { db } from "@/lib/db";
import { findDiscrepantActivityIds } from "@/lib/discrepant-activities";
import { invalidateDiffCache } from "@/lib/invalidate-diff-cache";
import { requireAdmin } from "@/lib/require-admin";
import {
  AccountItemDiscrepancy,
  AccountItemDiscrepancyWithDetails,
  ITEM_DISCREPANCY_PREFIX,
  ItemDiscrepancyWithDetails,
} from "@/types/item-discrepancies";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { accounts, activities, playerItems } from "@runeprofile/db";
import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape";

// Not exported: every export of this file can be called from outside.
async function readItems(accountId: string) {
  const [row] = await db
    .select({
      ids: playerItems.ids,
      quantities: playerItems.quantities,
      loggedAt: playerItems.loggedAt,
    })
    .from(playerItems)
    .where(eq(playerItems.accountId, accountId));
  if (!row) return [];
  return row.ids.map((id, i) => ({
    id,
    quantity: row.quantities[i]!,
    createdAt: row.loggedAt[i]!,
  }));
}

export async function getAccountItems(
  accountId: string,
  page: number = 1,
  pageSize: number = 50,
  searchItemId?: string,
  sortBy: string = "id",
) {
  await requireAdmin();

  const offset = (page - 1) * pageSize;

  // Get account info first
  console.log("Looking for account with ID:", accountId);
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { id: true, username: true },
  });

  console.log("Found account:", account);
  if (!account) {
    throw new Error(`Account not found with ID: ${accountId}`);
  }

  const itemIdNum = parseInt(searchItemId ?? "", 10);
  const found = (await readItems(accountId))
    .filter((item) => isNaN(itemIdNum) || item.id === itemIdNum)
    .sort((a, b) =>
      sortBy === "createdAt"
        ? b.createdAt.localeCompare(a.createdAt) || b.id - a.id
        : b.id - a.id,
    );
  const itemsPage = found.slice(offset, offset + pageSize);
  const hasMore = found.length > offset + pageSize;
  // Only the first page shows it.
  const totalCount = page === 1 ? found.length : 0;

  return {
    account,
    items: itemsPage,
    totalCount,
    hasMore,
    currentPage: page,
  };
}

export async function deleteAccountItems(accountId: string, itemIds: number[]) {
  await requireAdmin();

  if (!itemIds.length) {
    return { deleted: 0 };
  }

  // Verify all items belong to the account (security check)
  const owned = new Set((await readItems(accountId)).map(({ id }) => id));
  const validItemIds = itemIds.filter((id) => owned.has(id));

  if (validItemIds.length !== itemIds.length) {
    throw new Error("Some items do not belong to this account");
  }

  // Delete items
  await changeItems(accountId, { remove: validItemIds });

  await invalidateDiffCache(accountId);

  revalidatePath(`/accounts/${accountId}/items`);
  return { deleted: validItemIds.length };
}

export async function updateItemQuantity(
  accountId: string,
  itemId: number,
  newQuantity: number,
) {
  await requireAdmin();

  if (newQuantity <= 0) {
    // If quantity is 0 or negative, delete the item
    await changeItems(accountId, { remove: [itemId] });
  } else {
    // Update the quantity
    await changeItems(accountId, {
      quantities: [{ id: itemId, quantity: newQuantity }],
    });
  }

  await invalidateDiffCache(accountId);

  revalidatePath(`/accounts/${accountId}/items`);
  return { success: true };
}

export async function clearAllAccountItems(accountId: string) {
  await requireAdmin();

  // Delete all items for this account
  await removeAllItems(accountId);

  await invalidateDiffCache(accountId);

  revalidatePath(`/accounts/${accountId}/items`);
}

export async function getItemStats(accountId: string) {
  await requireAdmin();

  const items = await readItems(accountId);
  return {
    totalItems: items.length,
    totalQuantity: items.reduce((sum, { quantity }) => sum + quantity, 0),
  };
}

/**
 * Get the item discrepancy record for an account from KV (if any)
 */
export async function getAccountDiscrepancy(
  accountId: string,
): Promise<AccountItemDiscrepancy | null> {
  await requireAdmin();

  const { env } = getCloudflareContext();
  const key = `${ITEM_DISCREPANCY_PREFIX}${accountId}`;
  return env.KV.get<AccountItemDiscrepancy>(key, "json");
}

/**
 * Get detailed discrepancy info including item names and associated activities
 */
export async function getDiscrepancyDetails(
  accountId: string,
): Promise<AccountItemDiscrepancyWithDetails | null> {
  await requireAdmin();

  const discrepancy = await getAccountDiscrepancy(accountId);

  if (!discrepancy) {
    return null;
  }

  // Get associated new_item_obtained activities for items with realQuantity = 0
  const itemIdsToCheck = discrepancy.items
    .filter((item) => item.realQuantity === 0)
    .map((item) => item.itemId);

  const matchingActivities =
    itemIdsToCheck.length > 0
      ? await db
          .select({
            id: activities.id,
            data: activities.data,
            createdAt: activities.createdAt,
          })
          .from(activities)
          .where(
            and(
              eq(activities.accountId, accountId),
              eq(activities.type, "new_item_obtained"),
            ),
          )
      : [];

  const activityByItemId = new Map<
    number,
    { id: string; createdAt: string | null }
  >();
  for (const activity of matchingActivities) {
    const data = activity.data as { itemId: number };
    if (data.itemId && itemIdsToCheck.includes(data.itemId)) {
      const existing = activityByItemId.get(data.itemId);
      if (
        !existing ||
        (activity.createdAt &&
          new Date(activity.createdAt) > new Date(existing.createdAt || ""))
      ) {
        activityByItemId.set(data.itemId, {
          id: activity.id,
          createdAt: activity.createdAt,
        });
      }
    }
  }

  const itemsWithDetails: ItemDiscrepancyWithDetails[] = discrepancy.items.map(
    (item) => {
      const activity = activityByItemId.get(item.itemId);
      return {
        ...item,
        itemName:
          COLLECTION_LOG_ITEMS[item.itemId] || `Unknown Item (${item.itemId})`,
        activityId: activity?.id,
        activityCreatedAt: activity?.createdAt || undefined,
      };
    },
  );

  return {
    ...discrepancy,
    items: itemsWithDetails,
  };
}

/**
 * Reconcile all discrepancies for an account:
 * 1. Delete items where realQuantity = 0
 * 2. Update quantities for mismatched items
 * 3. Delete the activities this makes false
 * 4. Remove the discrepancy from KV
 */
export async function reconcileDiscrepancy(accountId: string): Promise<{
  itemsDeleted: number;
  itemsUpdated: number;
  activitiesDeleted: number;
}> {
  await requireAdmin();

  const { env } = getCloudflareContext();
  const discrepancy = await getAccountDiscrepancy(accountId);

  if (!discrepancy) {
    throw new Error("No discrepancy found for this account");
  }

  const itemsToDelete = discrepancy.items.filter(
    (item) => item.realQuantity === 0,
  );
  const itemsToUpdate = discrepancy.items.filter(
    (item) => item.realQuantity > 0,
  );

  const itemIdsToDelete = itemsToDelete.map((item) => item.itemId);
  const activityIdsToDelete = await findDiscrepantActivityIds(discrepancy);

  await changeItems(accountId, {
    remove: itemIdsToDelete,
    quantities: itemsToUpdate.map((item) => ({
      id: item.itemId,
      quantity: item.realQuantity,
    })),
    activityIds: activityIdsToDelete,
  });

  const key = `${ITEM_DISCREPANCY_PREFIX}${accountId}`;
  await env.KV.delete(key);

  await invalidateDiffCache(accountId);

  revalidatePath(`/accounts/${accountId}/items`);
  revalidatePath("/item-discrepancies");

  return {
    itemsDeleted: itemsToDelete.length,
    itemsUpdated: itemsToUpdate.length,
    activitiesDeleted: activityIdsToDelete.length,
  };
}

/**
 * Dismiss a discrepancy without taking action (removes from KV)
 */
export async function dismissDiscrepancy(accountId: string): Promise<void> {
  await requireAdmin();

  const { env } = getCloudflareContext();
  const key = `${ITEM_DISCREPANCY_PREFIX}${accountId}`;
  await env.KV.delete(key);

  revalidatePath(`/accounts/${accountId}/items`);
  revalidatePath("/item-discrepancies");
}
