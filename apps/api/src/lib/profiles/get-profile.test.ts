import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database, accounts, bossRecords } from "@runeprofile/db";

import { getProfileByUsername } from "~/lib/profiles/get-profile";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const account = (id: string, username: string) => ({
  id: id.repeat(28),
  username,
  accountType: 0,
});

beforeAll(async () => {
  await migrate(pglite, {
    migrationsFolder: "../../packages/db/drizzle",
  });
  await db
    .insert(accounts)
    .values([account("a", "Has Times"), account("b", "No Times")]);
  await db.insert(bossRecords).values({
    accountId: "a".repeat(28),
    killCounts: { zulrah: 10, "hunter rumours": 1204, "made up kc": 7 },
    personalBests: {
      zulrah: 45.6,
      "theatre of blood 3 players": 1018.8,
      "some made up boss": 4.2,
    },
  });
});

test("a profile carries its personal bests, without made up names", async () => {
  const profile = await getProfileByUsername(db, "has times");

  expect(profile.personalBests).toEqual([
    { page: "Zulrah", label: "Personal Best", seconds: 45.6, extra: false },
  ]);
  expect(profile.personalBestTables).toEqual([
    {
      page: "Theatre of Blood",
      columns: ["Normal"],
      rows: [
        { label: "Any size", seconds: [1018.8] },
        { label: "3", seconds: [1018.8] },
      ],
    },
  ]);
  const json = JSON.stringify(profile);
  expect(json).not.toContain("made up");
  expect(json).not.toContain("a".repeat(28));
});

test("a profile carries the kill counts the hiscores don't have", async () => {
  const profile = await getProfileByUsername(db, "has times");
  expect(profile.nonHiscoreKillCounts).toEqual([
    { page: "Hunter Guild", label: "Rumours Completed", count: 1204 },
  ]);
});

test("a profile without boss records has none", async () => {
  const profile = await getProfileByUsername(db, "No Times");
  expect(profile.nonHiscoreKillCounts).toEqual([]);
  expect(profile.personalBests).toEqual([]);
  expect(profile.personalBestTables).toEqual([]);
});
