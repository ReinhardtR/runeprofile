import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { beforeEach, describe, expect, test } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import { ProfileUpdates } from "~/lib/profiles/get-profile-updates";
import { updateProfile } from "~/lib/profiles/update-profile";

const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;

const ID = "a".repeat(28);
const BEAVER = 13322;
const HERON = 13320;
const TWISTED_BOW = 20997;

beforeEach(async () => {
  await client.exec(`
    DROP TABLE IF EXISTS bans;
    CREATE TABLE bans (account_id text PRIMARY KEY NOT NULL);
    DROP TABLE IF EXISTS hiscore_checks;
    CREATE TABLE hiscore_checks (account_id text PRIMARY KEY NOT NULL, raised_from date);
    DROP TABLE IF EXISTS clan_activities, activities, items, player_items, accounts;
    CREATE TABLE accounts (
      id text PRIMARY KEY NOT NULL,
      username text NOT NULL,
      pending_username text,
      reported_name text,
      account_type integer NOT NULL,
      clan_name text,
      clan_rank integer,
      clan_icon integer,
      clan_title text,
      group_name text,
      gim_group_size smallint,
      force_resync boolean DEFAULT false NOT NULL,
      force_resync_items boolean DEFAULT false NOT NULL,
      totals_day date,
      updated_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE items (
      account_id text NOT NULL REFERENCES accounts(id),
      id integer NOT NULL,
      quantity integer NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL,
      PRIMARY KEY (account_id, id)
    );
    CREATE TABLE player_items (
      account_id text PRIMARY KEY NOT NULL REFERENCES accounts(id),
      ids integer[] NOT NULL,
      quantities integer[] NOT NULL,
      logged_at timestamp[] NOT NULL
    );
    CREATE TABLE activities (
      id text PRIMARY KEY NOT NULL,
      account_id text NOT NULL REFERENCES accounts(id),
      type text NOT NULL,
      data json NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE clan_activities (
      activity_id text PRIMARY KEY NOT NULL REFERENCES activities(id),
      clan_name text NOT NULL,
      activity_type text NOT NULL,
      created_at timestamp DEFAULT now() NOT NULL
    );
    INSERT INTO accounts (id, username, account_type) VALUES ('${ID}', 'pgn', 0);
    INSERT INTO items (account_id, id, quantity)
      VALUES ('${ID}', ${BEAVER}, 1), ('${ID}', ${TWISTED_BOW}, 1);
  `);
});

const sync = (itemDeltas: ProfileUpdates["itemDeltas"]) =>
  updateProfile(
    db,
    {} as R2Bucket,
    {
      id: ID,
      username: "pgn",
      pendingUsername: null,
      reportedName: "pgn",
      lastReportedName: "pgn",
      totalsDay: null,
      raisedFrom: null,
      today: "2026-12-28",
      accountType: 0,
      clan: { name: "The Pax", rank: 1, icon: 1, title: "" },
      currentProfile: { username: "pgn" } as ProfileUpdates["currentProfile"],
      forceResync: false,
      itemsForceResynced: false,
      itemsMayLower: false,
      storedGimGroupSize: null,
      achievementDiaryTiers: [],
      combatAchievementTiers: [],
      combatAchievementVarps: { newVarps: null, oldVarps: null },
      items: [],
      itemDeltas,
      quests: [],
      skills: [],
    },
    [{ type: "level_up", data: { name: "Slayer", level: 99 } }],
  );

describe("duplicate pets", () => {
  test("are recorded with their new count, for the player and the clan", async () => {
    const { activities } = await sync([
      { id: BEAVER, delta: 1, cap: 1000 },
      { id: TWISTED_BOW, delta: 1, cap: 1000 },
    ]);

    const levelUp = { type: "level_up", data: { name: "Slayer", level: 99 } };
    const pet = { type: "pet_obtained", data: { itemId: BEAVER, count: 2 } };
    expect(activities).toEqual([levelUp, pet]);

    const stored = await client.query("SELECT type, data FROM activities");
    expect(stored.rows).toEqual([levelUp, pet]);

    const clan = await client.query(
      "SELECT clan_name, activity_type FROM clan_activities",
    );
    expect(clan.rows).toEqual([
      { clan_name: "the pax", activity_type: "level_up" },
      { clan_name: "the pax", activity_type: "pet_obtained" },
    ]);
  });

  test("need the pet to be in the log already", async () => {
    const { activities } = await sync([{ id: HERON, delta: 1, cap: 1000 }]);
    expect(activities.map((activity) => activity.type)).toEqual(["level_up"]);
  });
});

test("a ban during the sync stops it, and nothing is saved", async () => {
  await client.query("INSERT INTO bans VALUES ($1)", [ID]);
  await expect(sync([])).rejects.toThrow("banned");
  const { rows } = await client.query("SELECT clan_name FROM accounts");
  expect(rows).toEqual([{ clan_name: null }]);
  expect((await client.query("SELECT 1 FROM activities")).rows).toEqual([]);
});
