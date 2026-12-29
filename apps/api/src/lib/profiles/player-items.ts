import { asc, eq } from "drizzle-orm";

import { Database, accounts, items, playerItems } from "@runeprofile/db";

type Item = { id: number; quantity: number; createdAt: string };

/** What to read of `playerItems` with a profile, for `listItems`. */
export const itemColumns = {
  ids: true,
  quantities: true,
  loggedAt: true,
} as const;

/** A player's items by id, given the row that was read with their profile. */
export async function listItems(
  db: Database,
  accountId: string,
  row: { ids: number[]; quantities: number[]; loggedAt: string[] } | null,
): Promise<Item[]> {
  if (!row) return getItemsFromOldTable(db, accountId);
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
  if (row) {
    return row.ids.map((id, i) => ({ id, quantity: row.quantities[i]! }));
  }
  const items = await getItemsFromOldTable(db, accountId);
  return items.map(({ id, quantity }) => ({ id, quantity }));
}

/**
 * For players without a row in `player_items`: they weren't copied yet, or never
 * logged an item. Reading that as an empty log would post items they already
 * have to Discord as new ones.
 */
async function getItemsFromOldTable(db: Database, accountId: string) {
  // With the account, because dates are formatted differently on their own.
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: {},
    with: {
      items: {
        columns: { id: true, quantity: true, createdAt: true },
        orderBy: asc(items.id),
      },
    },
  });
  return account?.items ?? [];
}
