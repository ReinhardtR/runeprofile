import { Database } from "@runeprofile/db";

import { oldCorrect, oldDelete, oldIncrease, oldSave } from "./old-items";
import {
  correctItems,
  deleteItems,
  increaseItems,
  saveItems,
} from "./player-items";

const int = (max: number) => Math.floor(Math.random() * max);

/** One random write of any kind, to both tables. Returns what loot increases answered. */
export async function randomWrite(
  tx: Database,
  accountId: string,
  ids: number,
) {
  const pick = [
    ...new Set(Array.from({ length: 1 + int(5) }, () => 1 + int(ids))),
  ].sort((a, b) => a - b);
  const quantities = pick.map((id) => ({ id, quantity: 1 + int(300) }));
  const kind = Math.random();

  if (kind < 0.35) {
    await oldSave(tx, accountId, quantities, false);
    await saveItems(tx, accountId, quantities, false);
  } else if (kind < 0.45) {
    await oldSave(tx, accountId, quantities, true);
    await saveItems(tx, accountId, quantities, true);
  } else if (kind < 0.6) {
    await oldDelete(tx, accountId, pick);
    await deleteItems(tx, accountId, pick);
  } else if (kind < 0.7) {
    await oldCorrect(tx, accountId, quantities);
    await correctItems(tx, accountId, quantities);
  } else {
    const deltas = pick.map((id) => ({
      id,
      delta: 1 + int(3),
      cap: Math.random() < 0.5 ? 250 : 65535,
    }));
    const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;
    return {
      old: (await oldIncrease(tx, accountId, deltas)).sort(byId),
      new: (await increaseItems(tx, accountId, deltas)).sort(byId),
    };
  }
  return null;
}

// Every item that isn't the same in both tables, dates included.
export const DIFFERENCES = `
  with new as (
    select account_id, s.* from player_items, unnest(ids, quantities, logged_at) s(id, quantity, created_at)
  )
  (select account_id, id, quantity, created_at from items except all select * from new)
  union all
  (select * from new except all select account_id, id, quantity, created_at from items)`;
