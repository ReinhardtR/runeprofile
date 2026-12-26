import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import {
  runHiscoreChecks,
  scheduleHiscoreCheck,
} from "~/lib/boss-records/hiscore-checks";

const send = vi.hoisted(() => vi.fn());
vi.mock("~/internal/discord/messages/send", () => ({
  sendActivityMessages: send,
}));

const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;

const ID = "a".repeat(28);
const fetchMock = vi.fn();

beforeEach(async () => {
  send.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  await client.exec(`
    DROP TABLE IF EXISTS clan_activities, activities, hiscore_checks, skills, boss_records, accounts;
    CREATE TABLE accounts (
      id text PRIMARY KEY, username text, account_type int, clan_name text,
      updated_at timestamp DEFAULT now() - interval '1 day' NOT NULL
    );
    CREATE TABLE skills (account_id text, name text, xp int);
    CREATE TABLE boss_records (
      account_id text PRIMARY KEY, kill_counts jsonb NOT NULL,
      personal_bests jsonb NOT NULL, highest_kill_counts jsonb,
      updated_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE activities (
      id text PRIMARY KEY, account_id text, type text, data json,
      created_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE clan_activities (
      activity_id text PRIMARY KEY, clan_name text, activity_type text,
      created_at timestamp DEFAULT now() NOT NULL
    );
    CREATE TABLE hiscore_checks (
      account_id text PRIMARY KEY, next_check_at timestamp,
      failed_attempts smallint DEFAULT 0 NOT NULL, last_finished_at timestamp
    );
    INSERT INTO accounts (id, username, account_type, clan_name) VALUES ('${ID}', 'Some Player', 0, null);
    INSERT INTO skills VALUES ('${ID}', 'Attack', 1000000);
  `);
});
afterEach(() => vi.unstubAllGlobals());

const hiscores =
  (zulrah: number, attackXp = 1_000_000) =>
  () =>
    Promise.resolve(
      Response.json({
        skills: [{ id: 1, name: "Attack", rank: 1, level: 70, xp: attackXp }],
        activities: [{ id: 1, name: "Zulrah", rank: 1, score: zulrah }],
      }),
    );
const down = () => Promise.resolve(new Response("", { status: 503 }));

const schedule = () => scheduleHiscoreCheck(db, ID, undefined);
/** Makes the planned check due, and runs what is due. */
async function runDue() {
  await client.exec(
    "UPDATE hiscore_checks SET next_check_at = now() - interval '1 minute' WHERE next_check_at IS NOT NULL",
  );
  await runHiscoreChecks(db, {} as Env);
}
async function planned() {
  const { rows } = await client.query<{ minutes: number | null }>(
    "SELECT round(extract(epoch from next_check_at - now()) / 60)::int AS minutes FROM hiscore_checks",
  );
  return rows[0]?.minutes;
}

describe("scheduling", () => {
  test("only for players without kill counts from the plugin", async () => {
    await scheduleHiscoreCheck(db, ID, { zulrah: 5 });
    expect(await planned()).toBeUndefined();

    // Agility laps and junk are not boss kill counts
    await scheduleHiscoreCheck(db, ID, { "canifis rooftop": 50 });
    expect(await planned()).toBe(10);
  });

  test("not when the plugin reported some before", async () => {
    await client.exec(
      `INSERT INTO boss_records VALUES ('${ID}', '{"zulrah": 5}', '{}')`,
    );
    await schedule();
    expect(await planned()).toBeUndefined();
  });

  test("a sync with a check already planned writes nothing", async () => {
    const version = async () =>
      (await client.query("SELECT xmin::text, xmax::text FROM hiscore_checks"))
        .rows;
    await schedule();
    const before = await version();
    await schedule();
    expect(await version()).toEqual(before);
  });

  test("at most hourly, but always once more after a sync", async () => {
    await schedule();
    fetchMock.mockImplementation(hiscores(450));
    await runDue();
    expect(await planned()).toBeNull();
    await schedule();
    expect(await planned()).toBe(60);
  });
});

describe("a sync just before a check finishes", () => {
  test("gets a check of its own", async () => {
    await schedule();
    await client.exec("UPDATE accounts SET updated_at = now()");
    fetchMock.mockImplementation(hiscores(450));
    await runDue();
    expect(await planned()).toBe(60);
  });
});

describe("checks", () => {
  test("logs and posts a milestone", async () => {
    await schedule();
    fetchMock.mockImplementation(hiscores(450));
    await runDue();
    expect(send).not.toHaveBeenCalled();

    await schedule();
    fetchMock.mockImplementation(hiscores(505));
    await runDue();
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].activities).toEqual([
      { type: "kc_milestone", data: { boss: "Zulrah", kc: 500 } },
    ]);
  });

  test("retries with growing waits, then gives up until the next sync", async () => {
    await schedule();
    fetchMock.mockImplementation(down);
    const waits = [];
    for (let i = 0; i < 4; i++) {
      await runDue();
      waits.push(await planned());
      // A sync in between does not reset the retries
      if (i < 3) await schedule();
    }
    expect(waits).toEqual([10, 60, 360, null]);
    await runDue();
    expect(fetchMock).toHaveBeenCalledTimes(4);

    await schedule();
    expect(await planned()).toBe(60);
  });

  test("a failed check loses nothing", async () => {
    await schedule();
    fetchMock.mockImplementation(hiscores(450));
    await runDue();
    await schedule();
    fetchMock.mockImplementation(() => Promise.reject(new Error("timeout")));
    await runDue();
    fetchMock.mockImplementation(hiscores(505));
    await runDue();
    expect(send).toHaveBeenCalledOnce();
  });

  test("ignores hiscores that belong to someone else", async () => {
    await schedule();
    fetchMock.mockImplementation(hiscores(450));
    await runDue();
    await schedule();
    fetchMock.mockImplementation(hiscores(9_000, 5_000_000));
    await runDue();
    expect(send).not.toHaveBeenCalled();
    expect(await planned()).toBe(10);
  });

  test("an unreadable answer counts as a failed attempt", async () => {
    await schedule();
    fetchMock.mockImplementation(async () => Response.json({ error: "x" }));
    await runDue();
    expect(await planned()).toBe(10);
  });

  test("does not retry a player who is not on the hiscores", async () => {
    await schedule();
    fetchMock.mockResolvedValue(new Response("", { status: 404 }));
    await runDue();
    expect(await planned()).toBeNull();
  });

  test("stops a run when the hiscores are down", async () => {
    await client.exec(`
      INSERT INTO accounts (id, username, account_type, clan_name) SELECT 'p' || i, 'player ' || i, 0, null FROM generate_series(1, 20) i;
      INSERT INTO hiscore_checks (account_id, next_check_at) SELECT 'p' || i, now() FROM generate_series(1, 20) i;
    `);
    fetchMock.mockImplementation(down);
    await runDue();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
