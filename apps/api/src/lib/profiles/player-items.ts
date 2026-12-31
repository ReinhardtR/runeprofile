import { eq } from "drizzle-orm";

import { Database, playerItems } from "@runeprofile/db";

type Item = { id: number; quantity: number; createdAt: string };

/** What to read of `playerItems` with a profile, for `listItems`. */
export const itemColumns = {
  ids: true,
  quantities: true,
  loggedAt: true,
} as const;

/** A player's items by id, given the row that was read with their profile. */
export function listItems(
  row: { ids: number[]; quantities: number[]; loggedAt: string[] } | null,
): Item[] {
  if (!row) return [];
  return row.ids.map((id, i) => ({
    id,
    quantity: row.quantities[i]!,
    createdAt: row.loggedAt[i]!,
  }));
}

/** Just what a player has of each item. */
export async function getItemQuantities(
  db: Database,
  accountId: string,
): Promise<{ id: number; quantity: number }[]> {
  const row = await db.query.playerItems.findFirst({
    where: eq(playerItems.accountId, accountId),
    columns: { ids: true, quantities: true },
  });
  if (!row) return [];
  return row.ids.map((id, i) => ({ id, quantity: row.quantities[i]! }));
}
