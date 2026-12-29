import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import {
  getPlayerDiaries,
  savePlayerDiaries,
} from "~/lib/profiles/player-diaries";

const client = new PGlite();
const pglite = pgliteDrizzle(client, { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const ID = "a".repeat(28);
const OTHER = "b".repeat(28);

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
  await db.insert(schema.accounts).values([
    { id: ID, username: "alice", accountType: 0 },
    { id: OTHER, username: "bob", accountType: 0 },
  ]);
}, 60_000);

beforeEach(async () => {
  await db.delete(schema.playerDiaries);
});

/** Each as [area, tier, count]. */
const save = (id: string, ...changed: [number, number, number][]) =>
  db.transaction((tx) =>
    savePlayerDiaries(
      tx,
      id,
      changed.map(([areaId, tier, completedCount]) => ({
        areaId,
        tier,
        completedCount,
      })),
    ),
  );

const stored = async (id = ID) => {
  const [row] = (
    await client.query<{ tiers: number[]; counts: number[] }>(
      "select tiers, counts from player_diaries where account_id = $1",
      [id],
    )
  ).rows;
  return row;
};

test("stores a new player's tiers with their counts", async () => {
  await save(ID, [0, 0, 10], [0, 3, 2], [11, 1, 13]);
  expect(await stored()).toEqual({ tiers: [0, 3, 111], counts: [10, 2, 13] });
});

test("changes one count and keeps the rest", async () => {
  await save(ID, [1, 0, 10], [1, 1, 4], [2, 0, 7]);
  await save(ID, [1, 1, 12], [5, 2, 1]);
  expect(await stored()).toEqual({
    tiers: [10, 20, 11, 52],
    counts: [10, 7, 12, 1],
  });
});

test("saving the same count twice doesn't list a tier twice", async () => {
  await save(ID, [1, 0, 10]);
  await save(ID, [1, 0, 10]);
  expect(await stored()).toEqual({ tiers: [10], counts: [10] });
});

test("a force resync can lower a count, also to none", async () => {
  await save(ID, [1, 0, 10], [1, 1, 12]);
  await save(ID, [1, 0, 3], [1, 1, 0]);
  expect(await stored()).toEqual({ tiers: [10, 11], counts: [3, 0] });
});

test("reads them back by area and tier, and nothing for a player without any", async () => {
  expect(await getPlayerDiaries(db, ID)).toEqual([]);
  await save(ID, [11, 3, 2], [1, 1, 4], [0, 0, 10]);
  await save(ID, [1, 0, 10], [0, 0, 0]);
  expect(await getPlayerDiaries(db, ID)).toEqual([
    { areaId: 0, tier: 0, completedCount: 0 },
    { areaId: 1, tier: 0, completedCount: 10 },
    { areaId: 1, tier: 1, completedCount: 4 },
    { areaId: 11, tier: 3, completedCount: 2 },
  ]);
});

test("only touches this player, and writes nothing without changes", async () => {
  await save(OTHER, [1, 0, 10]);
  await save(ID);
  expect(await stored()).toBeUndefined();
  await save(ID, [1, 0, 2]);
  expect(await stored(OTHER)).toEqual({ tiers: [10], counts: [10] });
});

test("goes away with the account", async () => {
  const id = "c".repeat(28);
  await db
    .insert(schema.accounts)
    .values({ id, username: "carol", accountType: 0 });
  await save(id, [1, 0, 10]);
  await client.query("delete from accounts where id = $1", [id]);
  expect(await stored(id)).toBeUndefined();
});
