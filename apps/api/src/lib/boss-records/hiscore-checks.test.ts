import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";

import { checkHiscoreKillCounts } from "~/lib/boss-records/hiscore-checks";

const client = new PGlite();
const db = pgliteDrizzle(client, {
  schema,
  casing: "snake_case",
}) as unknown as Database;

const ID = "a".repeat(28);
const fetchMock = vi.fn();
const cooldowns = new Map<string, string>();
const kv = {
  get: async (key: string) => cooldowns.get(key) ?? null,
  put: async (key: string, value: string) => void cooldowns.set(key, value),
} as unknown as KVNamespace;

beforeEach(async () => {
  cooldowns.clear();
  vi.stubGlobal("fetch", fetchMock.mockReset());
  await client.exec(`
    DROP TABLE IF EXISTS clan_activities, activities, boss_records, accounts;
    CREATE TABLE accounts (id text PRIMARY KEY, clan_name text);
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
    INSERT INTO accounts VALUES ('${ID}', null);
  `);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const answer = (zulrah: number, attackXp = 1_000_000) =>
  fetchMock.mockImplementationOnce(async () =>
    Response.json({
      skills: [{ id: 1, name: "Attack", rank: 1, level: 70, xp: attackXp }],
      activities: [{ id: 1, name: "Zulrah", rank: 1, score: zulrah }],
    }),
  );
const check = (killCounts?: Record<string, number>) =>
  checkHiscoreKillCounts(db, kv, {
    id: ID,
    username: "Some Player",
    accountType: 0,
    skills: { Attack: 1_000_000 },
    killCounts,
  });
const ZULRAH_500 = [
  { type: "kc_milestone", data: { boss: "Zulrah", kc: 500 } },
];

test("logs a milestone passed since the previous sync", async () => {
  answer(450);
  expect(await check()).toEqual([]);
  answer(505);
  expect(await check()).toEqual(ZULRAH_500);
  answer(506);
  expect(await check()).toEqual([]);
});

test("only for players without kill counts from the plugin", async () => {
  await check({ zulrah: 5 });
  expect(fetchMock).not.toHaveBeenCalled();

  // Agility laps and junk are not boss kill counts
  answer(5);
  await check({ "canifis rooftop": 50 });
  expect(fetchMock).toHaveBeenCalledOnce();
});

test("also when the plugin only sent counts it reads from the client", async () => {
  await client.exec(
    `INSERT INTO boss_records VALUES ('${ID}', '{"guardians of the rift": 413}', '{}')`,
  );
  answer(5);
  await check({ "guardians of the rift": 413, "tormented demon": 2073 });
  expect(fetchMock).toHaveBeenCalledOnce();
});

test("not when the plugin reported some before", async () => {
  await client.exec(
    `INSERT INTO boss_records VALUES ('${ID}', '{"zulrah": 5}', '{}')`,
  );
  await check();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("retries once, then leaves it to a sync after the cooldown", async () => {
  answer(450);
  await check();

  vi.useFakeTimers({ toFake: ["setTimeout"] });
  fetchMock.mockClear();
  fetchMock.mockResolvedValue(new Response("", { status: 503 }));
  const failed = check();
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await failed).toEqual([]);
  expect(await check()).toEqual([]);
  expect(fetchMock).toHaveBeenCalledTimes(2);

  // Nothing was lost
  cooldowns.clear();
  answer(505);
  expect(await check()).toEqual(ZULRAH_500);
});

test("ignores hiscores that belong to someone else", async () => {
  answer(450);
  await check();
  answer(505, 5_000_000);
  expect(await check()).toEqual([]);
});

test("does not keep asking about a player who is not on the hiscores", async () => {
  fetchMock.mockResolvedValue(new Response("", { status: 404 }));
  expect(await check()).toEqual([]);
  expect(await check()).toEqual([]);
  expect(fetchMock).toHaveBeenCalledOnce();
});
