import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import {
  correctItems,
  deleteItems,
  increaseItems,
  saveItems,
} from "./player-items";
import { DIFFERENCES, randomWrite } from "./random-write";

const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;
const ID = "a".repeat(28);

beforeEach(() =>
  client.exec(`
    drop table if exists items, player_items;
    create table items (account_id text, id int, quantity int not null,
      created_at timestamp not null default now(), primary key (account_id, id));
    create table player_items (account_id text primary key, ids int[] not null,
      quantities int[] not null, logged_at timestamp[] not null);
  `),
);

const stored = async () =>
  (
    await client.query<{ id: number; quantity: number; at: string }>(
      `select s.id, s.quantity, s.at::text from player_items, unnest(ids, quantities, logged_at) s(id, quantity, at)`,
    )
  ).rows;

test("keeps the first logged date, and only lowers when told to", async () => {
  await saveItems(
    db,
    ID,
    [
      { id: 5, quantity: 3 },
      { id: 9, quantity: 1 },
    ],
    false,
  );
  const [five] = await stored();
  await saveItems(
    db,
    ID,
    [
      { id: 5, quantity: 2 },
      { id: 7, quantity: 1 },
    ],
    false,
  );
  const after = await stored();
  expect(after.map((i) => [i.id, i.quantity])).toEqual([
    [5, 3],
    [7, 1],
    [9, 1],
  ]);
  expect(after[0]).toEqual(five);
  expect(after[1]!.at > five!.at).toBe(true);
  await saveItems(db, ID, [{ id: 5, quantity: 2 }], true);
  expect((await stored())[0]).toEqual({ ...five, quantity: 2 });
});

test("a loot increase stops at the cap and never creates or lowers", async () => {
  expect(await increaseItems(db, ID, [{ id: 5, delta: 1, cap: 250 }])).toEqual(
    [],
  );
  await saveItems(
    db,
    ID,
    [
      { id: 5, quantity: 249 },
      { id: 6, quantity: 400 },
    ],
    false,
  );
  expect(
    await increaseItems(db, ID, [
      { id: 5, delta: 7, cap: 250 },
      { id: 6, delta: 7, cap: 250 },
      { id: 8, delta: 7, cap: 250 },
    ]),
  ).toEqual([
    { id: 5, quantity: 250 },
    { id: 6, quantity: 400 },
  ]);
  expect((await stored()).length).toBe(2);
});

test("an admin can correct and delete, but not add", async () => {
  await saveItems(db, ID, [{ id: 5, quantity: 3 }], false);
  await correctItems(db, ID, [
    { id: 5, quantity: 1 },
    { id: 6, quantity: 1 },
  ]);
  expect((await stored()).map((i) => [i.id, i.quantity])).toEqual([[5, 1]]);
  await deleteItems(db, ID, [5, 6]);
  expect(await stored()).toEqual([]);
});

test("ends up like the old table after any mix of writes", async () => {
  for (let i = 0; i < 1500; i++) {
    const account = String(i % 3).repeat(28);
    await db.transaction(async (tx) => {
      const applied = await randomWrite(tx as unknown as Database, account, 40);
      if (applied) expect(applied.new).toEqual(applied.old);
    });
    if (i % 50 === 0) {
      expect((await client.query(DIFFERENCES)).rows).toEqual([]);
    }
  }
  expect((await client.query(DIFFERENCES)).rows).toEqual([]);
  expect((await stored()).length).toBeGreaterThan(20);
}, 120_000);
