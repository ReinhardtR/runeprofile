import { db } from "@/lib/db";
import { and, eq, inArray } from "drizzle-orm";

import { activities } from "@runeprofile/db";

type Discrepancy = {
  accountId: string;
  detectedAt: string;
  items: { itemId: number; realQuantity: number }[];
};

/**
 * Whether reconciling these items makes an activity false: its item was never
 * obtained, or it announced more of a pet than had been obtained by the time
 * the discrepancy was found. A record can be old, so a later pet still counts.
 */
export function isDiscrepantActivity(
  activity: { type: string; data: unknown; createdAt: string },
  realQuantities: Map<number, number>,
  detectedAt: string,
): boolean {
  const data = activity.data as { itemId: number; count?: number };
  const realQuantity = realQuantities.get(data.itemId);
  if (realQuantity === undefined) return false;
  if (realQuantity === 0) return true;
  return (
    activity.type === "pet_obtained" &&
    (data.count ?? 1) > realQuantity &&
    // Stored in UTC, without saying so
    new Date(`${activity.createdAt}Z`) <= new Date(detectedAt)
  );
}

/** Ids of the account's activities that reconciling a discrepancy makes false. */
export async function findDiscrepantActivityIds({
  accountId,
  detectedAt,
  items,
}: Discrepancy): Promise<string[]> {
  if (items.length === 0) return [];

  const realQuantities = new Map(
    items.map((item) => [item.itemId, item.realQuantity]),
  );
  const candidates = await db
    .select({
      id: activities.id,
      type: activities.type,
      data: activities.data,
      createdAt: activities.createdAt,
    })
    .from(activities)
    .where(
      and(
        eq(activities.accountId, accountId),
        inArray(activities.type, ["new_item_obtained", "pet_obtained"]),
      ),
    );

  return candidates
    .filter((activity) =>
      isDiscrepantActivity(activity, realQuantities, detectedAt),
    )
    .map((activity) => activity.id);
}
