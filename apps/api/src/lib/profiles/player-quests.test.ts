import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import {
  getPlayerQuests,
  savePlayerQuests,
} from "~/lib/profiles/player-quests";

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
  await db.delete(schema.playerQuests);
});

const save = (id: string, changed: { id: number; state: number }[]) =>
  db.transaction((tx) => savePlayerQuests(tx, id, changed));

const stored = async (id = ID) => {
  const [row] = (
    await client.query<{ started: number[]; finished: number[] }>(
      "select started, finished from player_quests where account_id = $1",
      [id],
    )
  ).rows;
  return row;
};

test("stores a new player's quests by state, without the ones not started", async () => {
  await save(ID, [
    { id: 6, state: 2 },
    { id: 10, state: 1 },
    { id: 17, state: 0 },
  ]);
  expect(await stored()).toEqual({ started: [10], finished: [6] });
});

test("moves a finished quest and keeps the rest", async () => {
  await save(ID, [
    { id: 6, state: 2 },
    { id: 10, state: 1 },
    { id: 11, state: 1 },
  ]);
  await save(ID, [
    { id: 10, state: 2 },
    { id: 12, state: 1 },
  ]);
  expect(await stored()).toEqual({ started: [11, 12], finished: [6, 10] });
});

test("saving the same state twice doesn't list a quest twice", async () => {
  await save(ID, [{ id: 6, state: 2 }]);
  await save(ID, [{ id: 6, state: 2 }]);
  expect(await stored()).toEqual({ started: [], finished: [6] });
});

test("a force resync can put a quest back to not started", async () => {
  await save(ID, [
    { id: 6, state: 2 },
    { id: 10, state: 1 },
  ]);
  await save(ID, [
    { id: 6, state: 0 },
    { id: 10, state: 0 },
  ]);
  expect(await stored()).toEqual({ started: [], finished: [] });
});

test("reads them back by quest id, and nothing for a player without any", async () => {
  expect(await getPlayerQuests(db, ID)).toEqual([]);
  await save(ID, [
    { id: 17, state: 2 },
    { id: 10, state: 1 },
    { id: 6, state: 2 },
  ]);
  expect(await getPlayerQuests(db, ID)).toEqual([
    { id: 6, state: 2 },
    { id: 10, state: 1 },
    { id: 17, state: 2 },
  ]);
});

test("only touches this player, and writes nothing without changes", async () => {
  await save(OTHER, [{ id: 6, state: 2 }]);
  await save(ID, []);
  expect(await stored()).toBeUndefined();
  await save(ID, [{ id: 6, state: 1 }]);
  expect(await stored(OTHER)).toEqual({ started: [], finished: [6] });
});

test("goes away with the account", async () => {
  const id = "c".repeat(28);
  await db
    .insert(schema.accounts)
    .values({ id, username: "carol", accountType: 0 });
  await save(id, [{ id: 6, state: 2 }]);
  await client.query("delete from accounts where id = $1", [id]);
  expect(await stored(id)).toBeUndefined();
});
