import { and, eq, gt, inArray, sql } from "drizzle-orm";

import { Database, buildConflictUpdateColumns, items } from "@runeprofile/db";

type Runner = Pick<Database, "insert" | "update" | "delete">;

// The statements of update-profile.ts and the admin app, to compare against.
export const oldSave = (
  tx: Runner,
  accountId: string,
  changed: { id: number; quantity: number }[],
  mayLower: boolean,
) =>
  tx
    .insert(items)
    .values(changed.map((item) => ({ accountId, ...item })))
    .onConflictDoUpdate({
      target: [items.accountId, items.id],
      set: mayLower
        ? buildConflictUpdateColumns(items, ["quantity"])
        : { quantity: sql`greatest(${items.quantity}, excluded.quantity)` },
    });

export const oldDelete = (tx: Runner, accountId: string, ids: number[]) =>
  tx
    .delete(items)
    .where(and(eq(items.accountId, accountId), inArray(items.id, ids)));

export async function oldIncrease(
  tx: Runner,
  accountId: string,
  deltas: { id: number; delta: number; cap: number }[],
) {
  const applied: { id: number; quantity: number }[] = [];
  const groups = Map.groupBy(deltas, (d) => `${d.delta}:${d.cap}`);
  for (const group of groups.values()) {
    const { delta, cap } = group[0]!;
    applied.push(
      ...(await tx
        .update(items)
        .set({
          quantity: sql`least(${items.quantity} + ${delta}, greatest(${items.quantity}, ${cap}))`,
        })
        .where(
          and(
            eq(items.accountId, accountId),
            inArray(
              items.id,
              group.map((d) => d.id),
            ),
            gt(items.quantity, 0),
          ),
        )
        .returning({ id: items.id, quantity: items.quantity })),
    );
  }
  return applied;
}

export async function oldCorrect(
  tx: Runner,
  accountId: string,
  corrections: { id: number; quantity: number }[],
) {
  for (const { id, quantity } of corrections) {
    await tx
      .update(items)
      .set({ quantity })
      .where(and(eq(items.accountId, accountId), eq(items.id, id)));
  }
}
