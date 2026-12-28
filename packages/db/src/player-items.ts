import { SQL, and, eq, sql } from "drizzle-orm";

import { type Database } from "./drizzle";
import { accounts, playerItems } from "./schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Quantity = { id: number; quantity: number };

const ints = (values: number[]) => sql`${`{${values.join(",")}}`}::int[]`;

/**
 * Has to run before any write to `items` or `player_items`, in the same
 * transaction. Locks the account, so another write or the copy script waits. And
 * gives a player who wasn't copied yet a row with all their items: a row never
 * holds just the few items of one sync.
 */
export async function startSavingItems(tx: Transaction, accountId: string) {
  await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    .for("no key update");
  // On its own, so it sees what was written while waiting for the lock.
  await tx.execute(sql`
    insert into player_items (account_id, ids, quantities, logged_at)
    select ${accountId}, coalesce(array_agg(id order by id), '{}'),
      coalesce(array_agg(quantity order by id), '{}'),
      coalesce(array_agg(created_at order by id), '{}')
    from items where account_id = ${accountId}
    having not exists (select from player_items where account_id = ${accountId})
    on conflict do nothing`);
}

/**
 * Adds items and raises quantities. A quantity only goes down with `mayLower`,
 * and the date an item was first logged never changes.
 */
export async function savePlayerItems(
  tx: Transaction,
  accountId: string,
  changed: Quantity[],
  { mayLower }: { mayLower: boolean },
) {
  if (changed.length === 0) return;
  const quantity = mayLower
    ? sql`coalesce(n.quantity, s.quantity)`
    : sql`greatest(s.quantity, n.quantity)`;

  await tx.execute(sql`
    update player_items p set (ids, quantities, logged_at) = (
      select array_agg(id order by id), array_agg(${quantity} order by id),
        array_agg(coalesce(s.logged_at, now()::timestamp) order by id)
      from unnest(p.ids, p.quantities, p.logged_at) s(id, quantity, logged_at)
      full join unnest(${ints(changed.map((item) => item.id))}, ${ints(changed.map((item) => item.quantity))}) n(id, quantity)
        using (id)
    )
    where account_id = ${accountId}`);
}

export async function removePlayerItems(
  tx: Transaction,
  accountId: string,
  ids: number[],
) {
  if (ids.length === 0) return;
  await tx.execute(sql`
    update player_items p set (ids, quantities, logged_at) = (
      select coalesce(array_agg(id order by id), '{}'),
        coalesce(array_agg(quantity order by id), '{}'),
        coalesce(array_agg(logged_at order by id), '{}')
      from unnest(p.ids, p.quantities, p.logged_at) s(id, quantity, logged_at)
      where id <> all(${ints(ids)})
    )
    where account_id = ${accountId} and ids && ${ints(ids)}`);
}

/** Changes quantities only, so it can't add an item. `changes` is called c. */
const changeQuantities = (
  tx: Transaction,
  accountId: string,
  ids: number[],
  changes: SQL,
  quantity: SQL,
) =>
  tx
    .update(playerItems)
    .set({
      quantities: sql`array(
        select case when c.id is null then s.quantity else ${quantity} end
        from unnest(${playerItems.ids}, ${playerItems.quantities}) with ordinality s(id, quantity, i)
        left join ${changes} on c.id = s.id
        order by s.i
      )`,
    })
    .where(
      and(
        eq(playerItems.accountId, accountId),
        sql`${playerItems.ids} && ${ints(ids)}`,
      ),
    );

/**
 * Raises quantities by what the loot feed saw. Only of items the player already
 * has. Stops at the item's cap, but never lowers a quantity already above it.
 * Returns what they have of those items now.
 */
export async function increasePlayerItems(
  tx: Transaction,
  accountId: string,
  deltas: { id: number; delta: number; cap: number }[],
): Promise<Quantity[]> {
  if (deltas.length === 0) return [];
  const ids = deltas.map((item) => item.id);
  const [row] = await changeQuantities(
    tx,
    accountId,
    ids,
    sql`unnest(${ints(ids)}, ${ints(deltas.map((item) => item.delta))}, ${ints(deltas.map((item) => item.cap))}) c(id, delta, cap)`,
    sql`case when s.quantity > 0 then least(s.quantity + c.delta, greatest(s.quantity, c.cap)) else s.quantity end`,
  ).returning({
    increased: sql<Quantity[] | null>`(
      select json_agg(json_build_object('id', id, 'quantity', quantity) order by id)
      from unnest(${playerItems.ids}, ${playerItems.quantities}) s(id, quantity)
      where id = any(${ints(ids)}) and quantity > 0
    )`,
  });
  return row?.increased ?? [];
}

/** Sets exact quantities, of items the player already has. */
export async function setPlayerItemQuantities(
  tx: Transaction,
  accountId: string,
  changed: Quantity[],
) {
  if (changed.length === 0) return;
  const ids = changed.map((item) => item.id);
  await changeQuantities(
    tx,
    accountId,
    ids,
    sql`unnest(${ints(ids)}, ${ints(changed.map((item) => item.quantity))}) c(id, quantity)`,
    sql`c.quantity`,
  );
}
