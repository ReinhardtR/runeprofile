import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";
import { SKILLS } from "@runeprofile/runescape";

import {
  getPlayerSkills,
  savePlayerSkills,
} from "~/lib/profiles/player-skills";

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
  await db.delete(schema.playerSkills);
});

const save = (id: string, xp: Record<string, number>) =>
  db.transaction((tx) =>
    savePlayerSkills(
      tx,
      id,
      Object.entries(xp).map(([name, xp]) => ({ name, xp })),
    ),
  );

const stored = async (id = ID) => {
  const { rows } = await client.query<{ xp: number[] }>(
    "select xp from player_skills where account_id = $1",
    [id],
  );
  return rows[0]?.xp;
};

test("stores each skill in its own place, up to the last one known", async () => {
  await save(ID, { Mining: 300, Attack: 100 });
  expect(await stored()).toEqual([100, -1, 300]);
});

test("changes only the synced skills, whichever list is longer", async () => {
  await save(ID, { Attack: 100, Mining: 300 });
  await save(ID, { Strength: 400, Mining: 301 });
  expect(await stored()).toEqual([100, -1, 301, 400]);
  await save(ID, { Hitpoints: 200 });
  expect(await stored()).toEqual([100, 200, 301, 400]);
});

test("holds every skill, and the most XP there is", async () => {
  await save(ID, Object.fromEntries(SKILLS.map((name) => [name, 200_000_000])));
  expect(await stored()).toEqual(SKILLS.map(() => 200_000_000));
});

test("a force resync can lower XP, also to zero", async () => {
  await save(ID, { Attack: 100, Hitpoints: 200 });
  await save(ID, { Attack: 0, Hitpoints: 150 });
  expect(await stored()).toEqual([0, 150]);
});

test("reads back the skills with XP known, and nothing for a player without any", async () => {
  expect(await getPlayerSkills(db, ID)).toEqual([]);
  await save(ID, { Sailing: 5, Attack: 100, Mining: 0 });
  expect(await getPlayerSkills(db, ID)).toEqual([
    { name: "Attack", xp: 100 },
    { name: "Mining", xp: 0 },
    { name: "Sailing", xp: 5 },
  ]);
});

test("only touches this player, and writes nothing without changes", async () => {
  await save(OTHER, { Attack: 100 });
  await save(ID, {});
  expect(await stored()).toBeUndefined();
  await save(ID, { Attack: 50 });
  expect(await stored(OTHER)).toEqual([100]);
});

test("goes away with the account", async () => {
  const id = "c".repeat(28);
  await db
    .insert(schema.accounts)
    .values({ id, username: "carol", accountType: 0 });
  await save(id, { Attack: 100 });
  await client.query("delete from accounts where id = $1", [id]);
  expect(await stored(id)).toBeUndefined();
});
