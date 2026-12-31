import { db } from "@/lib/db";
import { eq, inArray } from "drizzle-orm";

import {
  activities,
  playerItems,
  removePlayerItems,
  setPlayerItemQuantities,
  startSavingItems,
} from "@runeprofile/db";

/**
 * Removes items, sets exact quantities of items the player has, and deletes the
 * activities this makes false. All or nothing.
 */
export async function changeItems(
  accountId: string,
  {
    remove = [],
    quantities = [],
    activityIds = [],
  }: {
    remove?: number[];
    quantities?: { id: number; quantity: number }[];
    activityIds?: string[];
  },
) {
  await db.transaction(async (tx) => {
    await startSavingItems(tx, accountId);
    await removePlayerItems(tx, accountId, remove);
    await setPlayerItemQuantities(tx, accountId, quantities);
    if (activityIds.length > 0) {
      await tx.delete(activities).where(inArray(activities.id, activityIds));
    }
  });
}

export async function removeAllItems(accountId: string) {
  await db.transaction(async (tx) => {
    await startSavingItems(tx, accountId);
    await tx
      .update(playerItems)
      .set({ ids: [], quantities: [], loggedAt: [] })
      .where(eq(playerItems.accountId, accountId));
  });
}
