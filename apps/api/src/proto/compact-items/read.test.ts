import { asc, eq, relations, sql } from "drizzle-orm";
import { drizzle as initDrizzle } from "drizzle-orm/postgres-js";
import { expect, test } from "vitest";

import * as schema from "@runeprofile/db";

import { playerItems } from "./player-items";

// Read the way get-profile.ts does, the new lists give the exact same answer.
test.skipIf(!process.env.PGURL)(
  "a profile's items read the same",
  { timeout: 120_000 },
  async () => {
    const accountsRelations = relations(schema.accounts, ({ many, one }) => ({
      items: many(schema.items),
      playerItems: one(playerItems, {
        fields: [schema.accounts.id],
        references: [playerItems.accountId],
      }),
    }));
    const db = initDrizzle(
      schema.drizzle({ connectionString: process.env.PGURL! }).$client,
      {
        schema: {
          accounts: schema.accounts,
          items: schema.items,
          playerItems,
          accountsRelations,
          itemsRelations: schema.itemsRelations,
        },
        casing: "snake_case",
      },
    );
    const some = await db.query.accounts.findMany({
      limit: 500,
      orderBy: sql`md5(id)`,
      with: {
        items: {
          columns: { id: true, quantity: true, createdAt: true },
          orderBy: asc(schema.items.id),
        },
        playerItems: true,
      },
    });
    let count = 0;
    for (const { items, playerItems: row } of some) {
      count += items.length;
      expect(
        row?.ids.map((id, i) => ({
          id,
          quantity: row.quantities[i],
          createdAt: row.loggedAt[i],
        })) ?? [],
      ).toEqual(items);
    }
    const one = await db
      .select()
      .from(playerItems)
      .where(eq(playerItems.accountId, some[0]!.id));
    console.log(
      count,
      "items",
      some[0]!.playerItems!.loggedAt[0],
      one[0]!.loggedAt[0],
    );
  },
);
