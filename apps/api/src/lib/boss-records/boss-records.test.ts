import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { beforeEach, describe, expect, test } from "vitest";
import { z } from "zod";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";
import { COLLECTION_LOG_TABS, CollectionLogPage } from "@runeprofile/runescape";

import {
  bossRecordsInputSchema,
  getBossRecords,
  recordBossRecords,
  recordHiscoreKillCounts,
  resolveNonHiscoreKillCounts,
  resolvePageCounters,
  resolvePersonalBestTables,
  resolvePersonalBests,
} from "~/lib/boss-records/boss-records";

const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;

const ID = "a".repeat(28);

beforeEach(async () => {
  await client.exec(`
    DROP TABLE IF EXISTS clan_activities;
    DROP TABLE IF EXISTS activities;
    DROP TABLE IF EXISTS boss_records;
    DROP TABLE IF EXISTS accounts;
    CREATE TABLE accounts (id text PRIMARY KEY NOT NULL, clan_name text);
    CREATE TABLE boss_records (
      account_id text PRIMARY KEY NOT NULL REFERENCES accounts(id),
      kill_counts jsonb NOT NULL,
      personal_bests jsonb NOT NULL,
      highest_kill_counts jsonb,
      updated_at timestamp DEFAULT now() NOT NULL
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
    INSERT INTO accounts (id, clan_name) VALUES ('${ID}', 'My Clan');
  `);
});

async function updatedAt() {
  const res = await client.query<{ t: string }>(
    "SELECT updated_at::text AS t FROM boss_records",
  );
  return res.rows[0]?.t;
}

describe("bossRecordsInputSchema", () => {
  const schema = z.object(bossRecordsInputSchema);

  test("drops invalid entries instead of failing the request", () => {
    const result = schema.safeParse({
      killCounts: { zulrah: 120, bad: -1, fraction: 1.5, ["x".repeat(101)]: 1 },
      personalBests: { zulrah: 54.6, wintrade: 9_999_999, zero: 0 },
    });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      killCounts: { zulrah: 120 },
      personalBests: { zulrah: 54.6 },
    });
  });

  test("ignores missing or malformed records", () => {
    expect(schema.parse({})).toEqual({
      killCounts: undefined,
      personalBests: undefined,
    });
    expect(schema.parse({ killCounts: "nope", personalBests: [1] })).toEqual({
      killCounts: undefined,
      personalBests: undefined,
    });
  });

  test("keeps at most 1000 entries", () => {
    const many = Object.fromEntries(
      Array.from({ length: 1500 }, (_, i) => [`boss ${i}`, i]),
    );
    const { killCounts } = schema.parse({ killCounts: many });
    expect(Object.keys(killCounts!)).toHaveLength(1000);
  });
});

describe("recordBossRecords", () => {
  test("creates the row, then merges new keys over old ones", async () => {
    await recordBossRecords(db, ID, {
      killCounts: { zulrah: 10, vorkath: 3 },
      personalBests: { zulrah: 61.2 },
    });
    await recordBossRecords(db, ID, {
      killCounts: { zulrah: 11, nex: 1 },
    });

    expect(await getBossRecords(db, ID)).toEqual({
      killCounts: { zulrah: 11, vorkath: 3, nex: 1 },
      personalBests: { zulrah: 61.2 },
    });
  });

  test("skips the write when nothing changed", async () => {
    await recordBossRecords(db, ID, { killCounts: { zulrah: 10, nex: 2 } });
    await client.exec("UPDATE boss_records SET updated_at = '2000-01-01'");

    // a subset of what is stored is not a change
    await recordBossRecords(db, ID, { killCounts: { zulrah: 10 } });
    expect(await updatedAt()).toBe("2000-01-01 00:00:00");

    await recordBossRecords(db, ID, { killCounts: { zulrah: 12 } });
    expect(await updatedAt()).not.toBe("2000-01-01 00:00:00");
  });

  test("does nothing when there is nothing to store", async () => {
    await recordBossRecords(db, ID, {});
    await recordBossRecords(db, ID, { killCounts: {}, personalBests: {} });
    expect(await getBossRecords(db, ID)).toBeNull();
  });
});

describe("KC milestones", () => {
  const sync = (killCounts: Record<string, number>) =>
    recordBossRecords(db, ID, { killCounts });
  const milestone = (boss: string, kc: number) => ({
    type: "kc_milestone",
    data: { boss, kc },
  });
  const logged = async () =>
    (await client.query<{ data: unknown }>("SELECT data FROM activities")).rows;

  test("logs a passed milestone once, for the player and their clan", async () => {
    expect(await sync({ zulrah: 499 })).toEqual([]);
    expect(await sync({ zulrah: 503 })).toEqual([milestone("Zulrah", 500)]);
    expect(await sync({ zulrah: 503 })).toEqual([]);
    expect(await sync({ zulrah: 504 })).toEqual([]);

    expect(await logged()).toEqual([{ data: { boss: "Zulrah", kc: 500 } }]);
    const clan = await client.query("SELECT clan_name FROM clan_activities");
    expect(clan.rows).toEqual([{ clan_name: "my clan" }]);
  });

  test("starts from counts stored before milestones existed", async () => {
    await client.exec(
      `INSERT INTO boss_records VALUES ('${ID}', '{"zulrah": 499, "vorkath": 800}', '{}')`,
    );
    expect(await sync({ zulrah: 500, vorkath: 801 })).toEqual([
      milestone("Zulrah", 500),
    ]);
  });

  test("a boss seen for the first time only counts on its first kill", async () => {
    // Nothing to compare a first sync with, not even a count of 1
    expect(await sync({ "tzkal-zuk": 1, zulrah: 900 })).toEqual([]);
    expect(await sync({ "sol heredit": 1, vorkath: 5_000 })).toEqual([
      milestone("Sol Heredit", 1),
    ]);
  });

  test("counts the plugin reads itself don't make a 1 a first kill", async () => {
    // Without Chat Commands, only rifts are known
    await sync({ "guardians of the rift": 413 });
    expect(
      await sync({ "guardians of the rift": 413, "tzkal-zuk": 1, zulrah: 900 }),
    ).toEqual([]);
    expect(await sync({ "sol heredit": 1 })).toEqual([
      milestone("Sol Heredit", 1),
    ]);
  });

  test("a count of 1 from a computer that is behind is no first kill", async () => {
    await sync({ zulrah: 500 });
    expect(await sync({ zulrah: 80, "sol heredit": 1 })).toEqual([]);
    // Playing on from there, a new one is
    expect(
      await sync({ zulrah: 80, "sol heredit": 1, "tzkal-zuk": 1 }),
    ).toEqual([milestone("TzKal-Zuk", 1)]);
  });

  test("a force resync corrects a count that was too high", async () => {
    await sync({ zulrah: 1_000_000 });
    expect(await sync({ zulrah: 499 })).toEqual([]);
    await recordBossRecords(
      db,
      ID,
      { killCounts: { zulrah: 499 } },
      { forceResync: true },
    );
    expect(await sync({ zulrah: 500 })).toEqual([milestone("Zulrah", 500)]);
  });

  test("does not repeat after a computer with older counts syncs", async () => {
    await sync({ zulrah: 499 });
    await sync({ zulrah: 505 });
    await sync({ zulrah: 480 });
    expect(await sync({ zulrah: 506 })).toEqual([]);
  });

  test("stays quiet when many counts jump at once", async () => {
    const bosses = ["zulrah", "vorkath", "kraken", "cerberus", "nex", "yama"];
    const all = (kc: number) =>
      Object.fromEntries(bosses.map((boss) => [boss, kc]));
    await sync(all(10));
    expect(await sync(all(3_000))).toEqual([]);
    expect(await logged()).toEqual([]);
  });

  test("a count that catches up is not logged, now or later", async () => {
    await sync({ venenatis: 700 });
    expect(await sync({ venenatis: 1_606 })).toEqual([]);
    expect(await sync({ venenatis: 1_607 })).toEqual([]);
    expect(await sync({ venenatis: 2_500 })).toEqual([
      milestone("Venenatis", 2_500),
    ]);
  });

  test("logs nothing on a force resync, and not later either", async () => {
    await sync({ zulrah: 499 });
    await recordBossRecords(
      db,
      ID,
      { killCounts: { zulrah: 500 } },
      { forceResync: true },
    );
    expect(await sync({ zulrah: 501 })).toEqual([]);
    expect(await logged()).toEqual([]);
  });

  test("one milestone when two syncs report it at the same time", async () => {
    await sync({ zulrah: 499 });
    const results = await Promise.all([
      sync({ zulrah: 500 }),
      sync({ zulrah: 501 }),
    ]);
    expect(results.flat()).toHaveLength(1);
  });

  test("hiscores and plugin counts share one history", async () => {
    const hiscores = async (counts: Record<string, number>) =>
      (await recordHiscoreKillCounts(db, ID, counts)).events;
    expect(await hiscores({ Zulrah: 450, "TzKal-Zuk": 1 })).toEqual([]);
    expect(await hiscores({ Zulrah: 510 })).toEqual([milestone("Zulrah", 500)]);
    // A bad reading, then the right one again
    expect(await hiscores({ Zulrah: 20 })).toEqual([]);
    expect(await hiscores({ Zulrah: 512 })).toEqual([]);
    // The plugin takes over
    expect(await sync({ zulrah: 513 })).toEqual([]);
    expect(await sync({ zulrah: 1_000 })).toEqual([milestone("Zulrah", 1_000)]);
    expect((await getBossRecords(db, ID))?.killCounts).toEqual({
      zulrah: 1_000,
    });
  });
});

const page = (name: string): CollectionLogPage =>
  COLLECTION_LOG_TABS.flatMap((t) => t.pages).find((p) => p.name === name)!;

describe("resolvePageCounters", () => {
  test("resolves every kill count and personal best on a multi-line page", () => {
    const records = {
      killCounts: { "corrupted gauntlet": 45, gauntlet: 312 },
      personalBests: { "corrupted gauntlet": 372.6, gauntlet: 580 },
    };

    expect(resolvePageCounters(page("The Gauntlet"), records)).toEqual([
      {
        label: "Corrupted Gauntlet completion count",
        shortLabel: "CG KC",
        type: "kc",
        value: 45,
      },
      {
        label: "Gauntlet completion count",
        shortLabel: "KC",
        type: "kc",
        value: 312,
      },
      {
        label: "Personal Best Corrupted",
        shortLabel: "CG PB",
        type: "pb",
        value: 372.6,
      },
      { label: "Personal Best", shortLabel: "PB", type: "pb", value: 580 },
    ]);
  });

  test("leaves lines without a plugin value unknown", () => {
    const records = { killCounts: { "dagannoth rex": 50 }, personalBests: {} };
    expect(
      resolvePageCounters(page("Dagannoth Kings"), records).map((c) => [
        c.label,
        c.value,
      ]),
    ).toEqual([
      ["Dagannoth Supreme kills", null],
      ["Dagannoth Prime kills", null],
      ["Dagannoth Rex kills", 50],
    ]);
    expect(resolvePageCounters(page("Zulrah"), null)).toEqual([
      { label: "Zulrah kills", shortLabel: "KC", type: "kc", value: null },
      { label: "Personal Best", shortLabel: "PB", type: "pb", value: null },
    ]);
  });

  test("uses the first candidate key the player has", () => {
    const records = {
      killCounts: { "the royal titans": 7 },
      personalBests: { "royal titan": 95 },
    };
    expect(
      resolvePageCounters(page("Royal Titans"), records).map((c) => c.value),
    ).toEqual([7, 95]);
  });
});

describe("resolveNonHiscoreKillCounts", () => {
  test("returns only known kill counts that aren't on the hiscores", () => {
    expect(
      resolveNonHiscoreKillCounts({
        killCounts: {
          "hunter rumours": 1204,
          "hallowed sepulchre": 310,
          // On the hiscores, so the website reads it there.
          zulrah: 50,
          "guardians of the rift": 413,
          // Read from the client by the plugin.
          "gnome restaurant hard deliveries": 32,
          "some made up boss": 4,
        },
      }),
    ).toEqual([
      {
        page: "Gnome Restaurant",
        label: "Gnome restaurant hard deliveries",
        count: 32,
      },
      {
        page: "Hallowed Sepulchre",
        label: "Grand Hallowed Coffins opened",
        count: 310,
      },
      { page: "Hunter Guild", label: "Rumours Completed", count: 1204 },
    ]);
  });

  test("is empty without records", () => {
    expect(resolveNonHiscoreKillCounts(null)).toEqual([]);
    expect(resolveNonHiscoreKillCounts({ killCounts: {} })).toEqual([]);
  });
});

describe("resolvePersonalBests", () => {
  test("returns only the personal bests a page has a line for", () => {
    expect(
      resolvePersonalBests({
        personalBests: {
          zulrah: 45.6,
          "tztok-jad": 1466.4,
          "some made up boss": 4.2,
          // In the page's table instead.
          "theatre of blood": 948,
        },
      }),
    ).toEqual([
      {
        page: "The Fight Caves",
        label: "Personal Best",
        seconds: 1466.4,
        extra: true,
      },
      { page: "Zulrah", label: "Personal Best", seconds: 45.6, extra: false },
    ]);
  });

  test("uses a faster team size time for The Nightmare's main line", () => {
    const line = (personalBests: Record<string, number>) =>
      resolvePersonalBests({ personalBests }).map((pb) => pb.seconds);
    expect(line({ nightmare: 900, "nightmare 5 players": 220 })).toEqual([220]);
    expect(line({ "nightmare 5 players": 220 })).toEqual([220]);
    expect(line({ nightmare: 200, "nightmare 5 players": 220 })).toEqual([200]);
  });

  test("is empty without records", () => {
    expect(resolvePersonalBests(null)).toEqual([]);
    expect(resolvePersonalBests({ personalBests: {} })).toEqual([]);
  });
});

describe("resolvePersonalBestTables", () => {
  test("keeps only the team sizes and modes with times", () => {
    expect(
      resolvePersonalBestTables({
        personalBests: {
          "theatre of blood": 948,
          // Faster than the overall time, so it is the fastest one.
          "theatre of blood 4 players": 940,
          "theatre of blood hard mode 5 players": 1200,
          "theatre of blood 99 players": 1,
        },
      }),
    ).toEqual([
      {
        page: "Theatre of Blood",
        columns: ["Normal", "Hard"],
        rows: [
          { label: "Any size", seconds: [940, 1200] },
          { label: "4", seconds: [940, null] },
          { label: "5", seconds: [null, 1200] },
        ],
      },
    ]);
  });

  test("lists Sepulchre floors and Jad challenges", () => {
    expect(
      resolvePersonalBestTables({
        personalBests: {
          "hallowed sepulchre floor 2": 40.8,
          "tzhaar-ket-rak's first challenge": 43,
        },
      }),
    ).toEqual([
      {
        page: "Hallowed Sepulchre",
        columns: [""],
        rows: [{ label: "Floor 2", seconds: [40.8] }],
      },
      {
        page: "TzHaar",
        columns: [""],
        rows: [{ label: "First challenge", seconds: [43] }],
      },
    ]);
  });

  test("is empty without records", () => {
    expect(resolvePersonalBestTables(null)).toEqual([]);
    expect(resolvePersonalBestTables({ personalBests: {} })).toEqual([]);
  });
});
