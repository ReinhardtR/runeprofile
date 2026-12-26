import { db } from "@/lib/db";
import { and, eq, inArray } from "drizzle-orm";

import { activities } from "@runeprofile/db";

type DiscrepantItem = { itemId: number; realQuantity: number };

/**
 * Whether reconciling these items makes an activity false: its item was never
 * obtained, or it announced more of a pet than were obtained.
 */
export function isDiscrepantActivity(
  activity: { type: string; data: unknown },
  realQuantities: Map<number, number>,
): boolean {
  const data = activity.data as { itemId: number; count?: number };
  const realQuantity = realQuantities.get(data.itemId);
  if (realQuantity === undefined) return false;
  if (realQuantity === 0) return true;
  return activity.type === "pet_obtained" && (data.count ?? 1) > realQuantity;
}

/** Ids of an account's activities that reconciling these items makes false. */
export async function findDiscrepantActivityIds(
  accountId: string,
  discrepantItems: DiscrepantItem[],
): Promise<string[]> {
  if (discrepantItems.length === 0) return [];

  const realQuantities = new Map(
    discrepantItems.map((item) => [item.itemId, item.realQuantity]),
  );
  const candidates = await db
    .select({
      id: activities.id,
      type: activities.type,
      data: activities.data,
    })
    .from(activities)
    .where(
      and(
        eq(activities.accountId, accountId),
        inArray(activities.type, ["new_item_obtained", "pet_obtained"]),
      ),
    );

  return candidates
    .filter((activity) => isDiscrepantActivity(activity, realQuantities))
    .map((activity) => activity.id);
}
