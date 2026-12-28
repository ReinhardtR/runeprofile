import { SQL, sql } from "drizzle-orm";
import * as t from "drizzle-orm/pg-core";

import { Database, accounts } from "@runeprofile/db";

/**
 * A player's collection log in one row, as three lists by item id: the i-th id,
 * quantity and first logged date belong together.
 */
export const playerItems = t.pgTable("player_items", {
  accountId: t
    .text("account_id")
    .notNull()
    .primaryKey()
    .references(() => accounts.id, { onDelete: "cascade" }),
  ids: t.integer().array().notNull(),
  quantities: t.integer().array().notNull(),
  loggedAt: t.timestamp("logged_at", { mode: "string" }).array().notNull(),
});

type Runner = Pick<Database, "execute">;

const ints = (values: number[]) => sql`${`{${values.join(",")}}`}::int[]`;

/**
 * Adds items and raises quantities. A quantity only goes down with `mayLower`,
 * and the first logged date of an item never changes.
 */
export async function saveItems(
  tx: Runner,
  accountId: string,
  changed: { id: number; quantity: number }[],
  mayLower: boolean,
) {
  if (changed.length === 0) return;
  const quantity = mayLower
    ? sql`coalesce(n.quantity, s.quantity)`
    : sql`greatest(s.quantity, n.quantity)`;

  await tx.execute(sql`
    insert into player_items as p (account_id, ids, quantities, logged_at)
    select ${accountId}, array_agg(id order by id), array_agg(quantity order by id), array_agg(now()::timestamp)
    from unnest(${ints(changed.map((i) => i.id))}, ${ints(changed.map((i) => i.quantity))}) n(id, quantity)
    on conflict (account_id) do update set (ids, quantities, logged_at) = (
      select array_agg(id order by id), array_agg(${quantity} order by id),
        array_agg(coalesce(s.logged_at, n.logged_at) order by id)
      from unnest(p.ids, p.quantities, p.logged_at) s(id, quantity, logged_at)
      full join unnest(excluded.ids, excluded.quantities, excluded.logged_at) n(id, quantity, logged_at)
        using (id)
    )`);
}

/** Removes items: a force resync, or an admin. */
export async function deleteItems(
  tx: Runner,
  accountId: string,
  ids: number[],
) {
  if (ids.length === 0) return;
  await tx.execute(sql`
    update player_items p set (ids, quantities, logged_at) = (
      select coalesce(array_agg(id order by i), '{}'), coalesce(array_agg(quantity order by i), '{}'),
        coalesce(array_agg(logged_at order by i), '{}')
      from unnest(p.ids, p.quantities, p.logged_at) with ordinality s(id, quantity, logged_at, i)
      where id <> all(${ints(ids)})
    )
    where account_id = ${accountId} and ids && ${ints(ids)}`);
}

// Only the quantities of items that are already there, so never a new item.
const setQuantities = (
  accountId: string,
  ids: number[],
  changes: SQL,
  quantity: SQL,
) => sql`
  update player_items p set quantities = array(
    select case when c.id is null then s.quantity else ${quantity} end
    from unnest(p.ids, p.quantities) with ordinality s(id, quantity, i)
    left join ${changes} on c.id = s.id and s.quantity > 0
    order by s.i
  )
  where account_id = ${accountId} and ids && ${ints(ids)}`;

/**
 * Loot increases. Stops at the item's cap, never lowers a count that is already
 * above it, and returns the resulting quantities.
 */
export async function increaseItems(
  tx: Runner,
  accountId: string,
  deltas: { id: number; delta: number; cap: number }[],
): Promise<{ id: number; quantity: number }[]> {
  if (deltas.length === 0) return [];
  const ids = deltas.map((d) => d.id);
  const update = setQuantities(
    accountId,
    ids,
    sql`unnest(${ints(ids)}, ${ints(deltas.map((d) => d.delta))}, ${ints(deltas.map((d) => d.cap))}) c(id, delta, cap)`,
    sql`least(s.quantity + c.delta, greatest(s.quantity, c.cap))`,
  );
  const result = await tx.execute(sql`${update}
    returning (
      select json_agg(json_build_object('id', id, 'quantity', quantity))
      from unnest(p.ids, p.quantities) s(id, quantity)
      where id = any(${ints(ids)}) and quantity > 0
    ) as applied`);
  // postgres-js returns the rows directly, pglite (tests) wraps them.
  const rows = (Array.isArray(result)
    ? result
    : (result as unknown as { rows: unknown[] }).rows) as unknown as {
    applied: { id: number; quantity: number }[] | null;
  }[];
  return rows[0]?.applied ?? [];
}

/** The admin app's corrections: exact quantities, for stored items only. */
export async function correctItems(
  tx: Runner,
  accountId: string,
  corrections: { id: number; quantity: number }[],
) {
  if (corrections.length === 0) return;
  const ids = corrections.map((c) => c.id);
  await tx.execute(
    setQuantities(
      accountId,
      ids,
      sql`unnest(${ints(ids)}, ${ints(corrections.map((c) => c.quantity))}) c(id, quantity)`,
      sql`c.quantity`,
    ),
  );
}
