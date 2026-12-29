import { db } from "@/lib/db";
import { and, eq, inArray } from "drizzle-orm";

import {
  activities,
  items,
  playerItems,
  removePlayerItems,
  setPlayerItemQuantities,
  startSavingItems,
} from "@runeprofile/db";

/**
 * Removes items, sets exact quantities of items the player has, and deletes the
 * activities this makes false. All or nothing, in both tables that store items.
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
    if (remove.length > 0) {
      await tx
        .delete(items)
        .where(and(eq(items.accountId, accountId), inArray(items.id, remove)));
    }
    await Promise.all(
      quantities.map(({ id, quantity }) =>
        tx
          .update(items)
          .set({ quantity })
          .where(and(eq(items.accountId, accountId), eq(items.id, id))),
      ),
    );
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
    await tx.delete(items).where(eq(items.accountId, accountId));
    await tx.delete(playerItems).where(eq(playerItems.accountId, accountId));
  });
}
