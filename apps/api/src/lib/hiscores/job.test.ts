import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { Effect } from "effect";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";
import { Database } from "@runeprofile/db";
import { SKILLS, placeholderUsername } from "@runeprofile/runescape";

import { Hiscores, HiscoresDown, NotOnHiscores } from "~/lib/hiscores/hiscores";
import {
  checkPlayers,
  planHiscoreChecks,
  requestHiscoreCheck,
  runHiscoreChecks,
} from "~/lib/hiscores/job";
import { settleRaised } from "~/lib/hiscores/store";
import { recordHistory } from "~/lib/history/player-history";
import { savePlayerSkills } from "~/lib/profiles/player-skills";

const posted = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("~/internal/discord/messages/send", () => ({
  sendActivityMessages: posted,
}));

const {
  accounts,
  activities,
  bossRecords,
  hiscoreChecks,
  playerHistory,
  supporters,
} = schema;
const client = new PGlite();
const pglite = pgliteDrizzle(client, { schema, casing: "snake_case" });
const db = pglite as unknown as Database;

const cache = new Map<string, string>();
const env = {
  KV: {
    get: async (key: string, type?: unknown) => {
      const value = cache.get(key) ?? null;
      return value && type === "json" ? JSON.parse(value) : value;
    },
    put: async (key: string, value: string) => void cache.set(key, value),
    delete: async (key: string) => void cache.delete(key),
  } as unknown as KVNamespace,
} as Env;

beforeAll(() =>
  migrate(pglite, {
    migrationsFolder: path.resolve(
      __dirname,
      "../../../../../packages/db/drizzle",
    ),
  }),
);
beforeEach(async () => {
  cache.clear();
  posted.mockClear();
  await db.execute(sql`truncate accounts cascade`);
});

const day = (daysAgo: number) =>
  new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);

async function addPlayer(
  name: string,
  syncedDaysAgo: number,
  xp: Record<string, number> = { Attack: 1_000, Mining: 2_000 },
  account: Partial<typeof accounts.$inferInsert> = {},
) {
  const updatedAt = sql`now() - ${syncedDaysAgo} * interval '1 day'`;
  await db.insert(accounts).values({
    id: name,
    username: name,
    accountType: 0,
    totalsDay: day(syncedDaysAgo),
    ...account,
    updatedAt: updatedAt as unknown as string,
  });
  await savePlayerSkills(
    db as never,
    name,
    Object.entries(xp).map(([name, xp]) => ({ name, xp })),
  );
}
const makeDue = (...ids: string[]) =>
  db
    .insert(hiscoreChecks)
    .values(ids.map((accountId) => ({ accountId, nextCheckAt: "2020-01-01" })))
    .onConflictDoUpdate({
      target: hiscoreChecks.accountId,
      set: { nextCheckAt: "2020-01-01" },
    });

type Answer = Record<string, number> | "down" | "missing" | "broken";
const run = async (answers: Record<string, Answer>, kc = {}) => {
  const asked: string[] = [];
  const summary = await Effect.runPromise(
    checkPlayers(db, env, 240).pipe(
      Effect.provideService(Hiscores, {
        lookUp: (username) => {
          asked.push(username);
          const xp = answers[username] ?? "missing";
          if (xp === "down") return Effect.fail(new HiscoresDown());
          if (xp === "broken") return Effect.die(new Error("A bug"));
          if (xp === "missing") return Effect.fail(new NotOnHiscores());
          return Effect.succeed({
            skills: SKILLS.map((name, id) => ({
              ...{ id, name, rank: 1, level: 1 },
              xp: xp[name] ?? -1,
            })),
            activities: Object.entries(kc).map(([name, score], id) => ({
              ...{ id, name, rank: 1 },
              score: score as number,
            })),
          });
        },
      }),
    ),
  );
  return { asked, ...summary };
};

const getPlayer = async (id: string) => {
  const row = (await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    with: { playerSkills: true, hiscoreCheck: true, bossRecords: true },
  }))!;
  const events = await db
    .select({ type: activities.type, data: activities.data })
    .from(activities)
    .where(eq(activities.accountId, id));
  return {
    ...row,
    attack: row.playerSkills!.xp[0],
    mining: row.playerSkills!.xp[2],
    check: row.hiscoreCheck,
    events,
  };
};
const daysUntil = (timestamp: string | null | undefined) =>
  timestamp
    ? Math.round((Date.parse(`${timestamp}Z`) - Date.now()) / 86_400_000)
    : null;

describe("a check", () => {
  test("raises XP and kill counts, and keeps the day before", async () => {
    await addPlayer("a", 3);
    const { updatedAt } = await getPlayer("a");
    await makeDue("a");
    expect(await run({ a: { Attack: 1_500 } }, { Zulrah: 40 })).toMatchObject({
      asked: ["a"],
      gained: 1,
      isDown: false,
    });

    const player = await getPlayer("a");
    expect(player).toMatchObject({
      attack: 1_500,
      mining: 2_000,
      totalsDay: day(0),
      // It's not a sync.
      updatedAt,
      bossRecords: { highestKillCounts: { Zulrah: 40 }, killCounts: {} },
      check: { raisedFrom: day(3), waitDays: 7, misses: 0 },
    });
    expect(daysUntil(player.check!.nextCheckAt)).toBe(7);
    const [history] = await db
      .select()
      .from(playerHistory)
      .where(eq(playerHistory.accountId, "a"));
    expect(history!.totals).toEqual([1_000, 2_000]);
  });

  test("logs and posts a level when our numbers are recent", async () => {
    await addPlayer("a", 3, { Attack: 13_000_000 });
    await makeDue("a");
    await run({ a: { Attack: 13_034_431, Sailing: 14_000_000 } });
    const event = { type: "level_up", data: { name: "Attack", level: 99 } };
    expect((await getPlayer("a")).events).toEqual([event]);
    expect(posted).toHaveBeenCalledOnce();
    expect(posted).toHaveBeenCalledWith(
      expect.objectContaining({ rsn: "a", activities: [event] }),
    );
  });

  test("keeps quiet about old progress, but stores it", async () => {
    await addPlayer("a", 9, { Attack: 13_000_000 });
    await db.insert(bossRecords).values({
      accountId: "a",
      killCounts: { zulrah: 90 },
      personalBests: {},
    });
    await makeDue("a");
    await run({ a: { Attack: 13_034_431 } }, { Zulrah: 505 });
    expect(await getPlayer("a")).toMatchObject({
      attack: 13_034_431,
      bossRecords: { highestKillCounts: { Zulrah: 505 } },
      events: [],
    });
    expect(posted).not.toHaveBeenCalled();
  });

  test("numbers that stayed the same count as recent from then on", async () => {
    await addPlayer("a", 9, { Attack: 13_000_000 });
    await makeDue("a");
    await run({ a: { Attack: 13_000_000 } });
    expect(await getPlayer("a")).toMatchObject({
      totalsDay: day(0),
      check: { raisedFrom: null, gainedAt: null, waitDays: 7 },
    });
  });

  test("stores nothing of someone else", async () => {
    await addPlayer("less", 30);
    await addPlayer("more", 30);
    await addPlayer("claimed", 30);
    await addPlayer("claimer", 2, {}, { pendingUsername: "Claimed" });
    const hidden = placeholderUsername();
    await addPlayer(hidden, 30);
    await makeDue("less", "more", "claimed", "claimer", hidden);
    const { asked, ...summary } = await run({
      less: { Attack: 5_000, Mining: 1_999 },
      more: { Attack: 200_000_000 },
    });
    expect(asked.sort()).toEqual(["less", "more"]);
    expect(summary).toMatchObject({
      less_xp: 1,
      too_much_xp: 1,
      no_name: 3,
    });
    for (const id of ["less", "more", "claimed"]) {
      expect(await getPlayer(id)).toMatchObject({
        attack: 1_000,
        totalsDay: day(30),
        check: { nextCheckAt: null, raisedFrom: null },
      });
    }
  });

  test("one player who breaks it doesn't stop the others", async () => {
    await addPlayer("a", 9);
    await addPlayer("b", 9);
    await makeDue("a", "b");
    expect(await run({ a: "broken", b: { Attack: 1_100 } })).toMatchObject({
      failed: 1,
      gained: 1,
    });
  });

  test("skips who synced in the last day", async () => {
    await addPlayer("a", 0.5);
    await makeDue("a");
    expect(await run({})).toMatchObject({ asked: [], synced: 1 });
  });

  test("doesn't believe right away that a player is gone", async () => {
    await addPlayer("a", 9);
    for (let i = 1; i <= 4; i++) {
      await makeDue("a");
      await run({});
      expect((await getPlayer("a")).check!.misses).toBe(i);
      expect((await getPlayer("a")).check!.nextCheckAt).not.toBeNull();
    }
    await makeDue("a");
    await run({});
    expect((await getPlayer("a")).check).toMatchObject({
      nextCheckAt: null,
      misses: 0,
    });
  });

  test("stops asking when the hiscores are down, and then pauses", async () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"];
    for (const id of ids) await addPlayer(id, 9);
    await makeDue(...ids);
    const summary = await run(
      Object.fromEntries(ids.map((id) => [id, "down"])),
    );
    expect(summary).toMatchObject({ down: 5, skipped: 2, isDown: true });
    expect((await getPlayer("a")).attack).toBe(1_000);
  });
});

describe("the queue", () => {
  const getQueue = async () =>
    (await db.select().from(hiscoreChecks))
      .filter((row) => row.nextCheckAt !== null)
      .map((row) => row.accountId)
      .sort();

  test("a player is taken once", async () => {
    await addPlayer("a", 9);
    await makeDue("a");
    const [first, second] = [await run({ a: {} }), await run({ a: {} })];
    expect([first.asked, second.asked]).toEqual([["a"], []]);
  });

  test("everything is off without a speed", async () => {
    await addPlayer("a", 9);
    await planHiscoreChecks(db, env.KV);
    await requestHiscoreCheck(db, env.KV, "a");
    expect(await getQueue()).toEqual([]);
    await makeDue("a");
    await runHiscoreChecks(db, env);
    expect((await getPlayer("a")).check!.nextCheckAt).toContain("2020-01-01");
  });

  test("plans supporters, their clan, and who stopped syncing", async () => {
    cache.set("hiscore-checks-per-minute", "60");
    await addPlayer("supporter", 200);
    await addPlayer("clan supporter", 2, {}, { clanName: "The Clan" });
    await addPlayer("member", 200, {}, { clanName: "the clan" });
    await addPlayer("active member", 0.2, {}, { clanName: "the clan" });
    await addPlayer("other", 2, {}, { clanName: "Other" });
    await addPlayer("stopped", 9);
    await addPlayer("forgotten", 91);
    await db.insert(supporters).values([
      { accountId: "supporter", patreonTier: "supporter" },
      { accountId: "clan supporter", hasFreeClanPerks: true },
    ]);
    await planHiscoreChecks(db, env.KV);
    expect(await getQueue()).toEqual([
      "clan supporter",
      "member",
      "stopped",
      "supporter",
    ]);
  });

  test("gives who was given up on another turn after a sync", async () => {
    cache.set("hiscore-checks-per-minute", "60");
    await addPlayer("a", 9);
    await addPlayer("b", 9);
    await db.insert(hiscoreChecks).values([
      { accountId: "a", checkedAt: "2020-01-01" },
      { accountId: "b", checkedAt: `${day(1)} 00:00:00` },
    ]);
    await planHiscoreChecks(db, env.KV);
    expect(await getQueue()).toEqual(["a"]);
  });

  test("opening a profile asks for a check, at most once a day", async () => {
    cache.set("hiscore-checks-per-minute", "60");
    await addPlayer("old", 200);
    await addPlayer("fresh", 0.2);
    await requestHiscoreCheck(db, env.KV, "OLD");
    await requestHiscoreCheck(db, env.KV, "fresh");
    expect(await getQueue()).toEqual(["old"]);
    await db
      .update(hiscoreChecks)
      .set({ nextCheckAt: null, checkedAt: sql`now()` as unknown as string });
    await requestHiscoreCheck(db, env.KV, "old");
    expect(await getQueue()).toEqual([]);
  });
});

describe("the next sync", () => {
  beforeEach(async () => {
    await addPlayer("a", 9);
    await db.insert(bossRecords).values({
      accountId: "a",
      killCounts: { zulrah: 10 },
      personalBests: {},
      highestKillCounts: { Zulrah: 10 },
    });
    await makeDue("a");
    await run(
      { a: { Attack: 9_000, Cooking: 500 } },
      { Zulrah: 400, Vorkath: 60 },
    );
  });
  const settle = (synced: Record<string, number>) =>
    settleRaised(db, env.KV, "a", day(9), synced);

  test("agrees, so everything stays", async () => {
    expect(await settle({ Attack: 9_100, Mining: 2_000, Cooking: 500 })).toBe(
      false,
    );
    expect(await getPlayer("a")).toMatchObject({
      attack: 9_000,
      check: { raisedFrom: null },
    });
  });

  test("has less, so it was someone else and their numbers go", async () => {
    // The day with their numbers is over too.
    await recordHistory(db, "a", {
      day: day(0),
      totals: new Map([
        [1, 9_000],
        [173, 400],
      ]),
    });
    expect(await settle({ Attack: 1_200, Mining: 2_000 })).toBe(true);
    const player = await getPlayer("a");
    expect(player.attack).toBe(1_000);
    expect(player.playerSkills!.xp.filter((xp) => xp > 0)).toEqual([
      1_000, 2_000,
    ]);
    expect(player).toMatchObject({
      bossRecords: { highestKillCounts: { Zulrah: 10 } },
      check: { raisedFrom: null },
    });
    const months = await db
      .select()
      .from(playerHistory)
      .where(eq(playerHistory.accountId, "a"));
    expect(months.flatMap((month) => month.totals)).toEqual([1_000, 2_000, 10]);
  });
});
