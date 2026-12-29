import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";
import {
  Database,
  accounts,
  activities,
  clanActivities,
} from "@runeprofile/db";
import { ActivityEvent } from "@runeprofile/runescape";

import { getAllClanMembers } from "~/lib/clan/get-clan-members";
import { getClanMoments } from "~/lib/clan/get-clan-moments";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const NOW = Date.parse("2026-12-26T12:00:00Z");
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const TWISTED_BOW = 20997;
const RANGER_BOOTS = 2577;
const BEAVER = 13322;
const id = (letter: string) => letter.repeat(28);

let kv: KVNamespace;
let store: Map<string, string>;
let background: Promise<unknown>[];

const moments = async (now = NOW) => {
  const result = await getClanMoments({
    db,
    kv,
    clanName: "The Pax",
    waitUntil: (promise) => background.push(promise),
    now,
  });
  return {
    ...result,
    summary: result.moments.map((m) => `${m.kind}: ${m.member.username}`),
  };
};

let nextId = 0;
async function addEvent(who: string, event: ActivityEvent, at = NOW - DAY) {
  const activityId = `00000000-0000-0000-0000-${String(nextId++).padStart(12, "0")}`;
  const createdAt = new Date(at).toISOString();
  await db
    .insert(activities)
    .values({ id: activityId, accountId: id(who), ...event, createdAt });
  await db.insert(clanActivities).values({
    activityId,
    clanName: "the pax",
    activityType: event.type,
    createdAt,
  });
  return activityId;
}
const drop = (value: number, itemId = TWISTED_BOW): ActivityEvent => ({
  type: "valuable_drop",
  data: { itemId, value },
});

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
});

beforeEach(async () => {
  store = new Map();
  background = [];
  kv = {
    get: async (key: string) => JSON.parse(store.get(key) ?? "null"),
    put: async (key: string, value: string) => void store.set(key, value),
  } as unknown as KVNamespace;

  const member = (letter: string, username: string, clanRank: number) => ({
    id: id(letter),
    username,
    accountType: 0,
    clanName: "The Pax",
    clanRank,
    clanIcon: 1,
    clanTitle: "Member",
  });
  await db
    .insert(accounts)
    .values([
      member("a", "Alice", 1),
      member("b", "bob", 5),
      { ...member("c", "Left", 9), clanName: "Other" },
      { ...member("d", "Banned", 0), banned: true },
    ]);
});

afterEach(async () => {
  await db.delete(clanActivities);
  await db.delete(activities);
  await db.delete(accounts);
});

test("one player can win several, and only this week counts", async () => {
  await addEvent("a", drop(900));
  await addEvent("a", drop(300, RANGER_BOOTS));
  await addEvent("b", drop(5_000), NOW - 8 * DAY);
  await addEvent("b", {
    type: "new_item_obtained",
    data: { itemId: BEAVER },
  });

  const { moments: list, summary, source } = await moments();
  expect(source).toBe("miss");
  expect(summary).toEqual([
    "biggest_drop: Alice",
    "rarest_drop: Alice",
    "most_money: Alice",
    "new_pet: bob",
    "most_log_slots: bob",
  ]);
  expect(list[0]).toMatchObject({ value: 900, itemName: "Twisted bow" });
  expect(list[2]).toMatchObject({
    value: 1200,
    dropCount: 2,
    drops: [
      { itemId: TWISTED_BOW, itemName: "Twisted bow", value: 900 },
      { itemId: RANGER_BOOTS, itemName: "Ranger boots", value: 300 },
    ],
  });
  expect(list[4]).toMatchObject({ value: 1, itemIds: [BEAVER] });
});

test("members who left or are banned can't win", async () => {
  await addEvent("a", drop(100));
  await addEvent("c", drop(900));
  await addEvent("d", drop(800));
  expect((await moments()).summary[0]).toBe("biggest_drop: Alice");
});

test("never exposes account ids", async () => {
  await addEvent("a", drop(100));
  expect(JSON.stringify((await moments()).moments)).not.toContain(id("a"));
});

test("serves from cache, refreshes behind it, then reads only what's new", async () => {
  await addEvent("a", drop(100));
  await moments();
  await addEvent("b", drop(200), NOW + 8 * MINUTE);

  const soon = await moments(NOW + 9 * MINUTE);
  expect([soon.source, soon.summary[0]]).toEqual([
    "fresh",
    "biggest_drop: Alice",
  ]);

  const later = await moments(NOW + 20 * MINUTE);
  expect([later.source, later.summary[0]]).toEqual([
    "stale",
    "biggest_drop: Alice",
  ]);
  await Promise.all(background);

  const refreshed = await moments(NOW + 21 * MINUTE);
  expect([refreshed.source, refreshed.summary[0]]).toEqual([
    "fresh",
    "biggest_drop: bob",
  ]);
  // Alice's older drop is still known, and nothing is counted twice.
  expect(JSON.parse(store.get("clan-week:v1:the pax")!).events).toHaveLength(2);
});

test("after an hour it waits for new moments instead of showing old ones", async () => {
  await addEvent("a", drop(900), NOW - 7 * DAY + MINUTE);
  await addEvent("b", drop(100));
  expect((await moments()).summary[0]).toBe("biggest_drop: Alice");

  const later = await moments(NOW + 2 * 60 * MINUTE);
  expect([later.source, later.summary[0]]).toEqual([
    "miss",
    "biggest_drop: bob",
  ]);
});

test("a deleted activity is gone after the daily rebuild", async () => {
  const deleted = await addEvent("a", drop(900), NOW);
  await addEvent("b", drop(100), NOW);
  await moments();
  await db.delete(activities).where(eq(activities.id, deleted));

  expect((await moments(NOW + DAY)).summary[0]).toBe("biggest_drop: bob");
});

test("still answers when the cache can't be written", async () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  kv.put = async () => {
    throw new Error("limit reached");
  };
  await addEvent("a", drop(100));
  expect((await moments()).summary[0]).toBe("biggest_drop: Alice");
  expect(error).toHaveBeenCalled();
  error.mockRestore();
});

test("levels and XP aren't moments", async () => {
  await addEvent("a", {
    type: "level_up",
    data: { name: "Attack", level: 99 },
  });
  await addEvent("a", {
    type: "xp_milestone",
    data: { name: "Attack", xp: 100_000_000 },
  });
  expect((await moments()).moments).toEqual([]);
});

test("a quiet clan has no moments", async () => {
  expect((await moments()).moments).toEqual([]);
});

test("lists all members, highest rank first", async () => {
  const members = await getAllClanMembers(db, "the pax");
  expect(members.map((m) => m.username)).toEqual(["bob", "Alice", "Banned"]);
  expect(JSON.stringify(members)).not.toContain(id("a"));
});
