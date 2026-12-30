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

import { profilesRouter } from "~/internal/routes/profiles";
import { addActivities } from "~/lib/activity-log/add-activities";
import { Hiscores, HiscoresDown, NotOnHiscores } from "~/lib/hiscores/hiscores";
import {
  checkPlayers,
  planHiscoreChecks,
  requestHiscoreCheck,
  runHiscoreChecks,
} from "~/lib/hiscores/job";
import { getSyncedSkills, settleRaised } from "~/lib/hiscores/store";
import { recordHistory } from "~/lib/history/player-history";
import * as profileUpdates from "~/lib/profiles/get-profile-updates";
import { savePlayerSkills } from "~/lib/profiles/player-skills";

vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<object>()),
  drizzle: () => db,
}));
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
let onCached = async () => {};
const env = {
  KV: {
    get: async (key: string, type?: unknown) => {
      const value = cache.get(key) ?? null;
      return value && type === "json" ? JSON.parse(value) : value;
    },
    put: async (key: string, value: string) => {
      cache.set(key, value);
      await onCached();
    },
    delete: async (key: string) => void cache.delete(key),
  } as unknown as KVNamespace,
  // No player models.
  BUCKET: { get: async () => null, delete: async () => {} } as unknown,
} as Env;

beforeAll(async () => {
  // Like the real one. This one takes over the computer's.
  await client.exec("set time zone 'UTC'");
  await migrate(pglite, {
    migrationsFolder: path.resolve(
      __dirname,
      "../../../../../packages/db/drizzle",
    ),
  });
});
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

/** A real one, by the plugin. */
const sync = async (
  id: string,
  xp: Record<string, number>,
  username = "Player",
) => {
  const response = await profilesRouter.request(
    "/",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...{ id, username, accountType: 0, items: {}, quests: {} },
        skills: xp,
      }),
    },
    env,
    { waitUntil: () => {}, passThroughOnException: () => {}, props: {} },
  );
  expect(response.status).toBe(200);
};

type Answer = Record<string, number> | "down" | "missing" | "broken";
const run = async (
  answers: Record<string, Answer>,
  kc = {},
  onLookUp = async () => {},
) => {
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
          return Effect.as(Effect.promise(onLookUp), {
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
  const { results, ...rest } = summary;
  return { asked, ...results, ...rest };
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
      check: { raisedFrom: day(3), misses: 0 },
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

  test("logs what happened between two weekly checks", async () => {
    await addPlayer("a", 40, { Attack: 13_000_000 });
    await db.insert(hiscoreChecks).values({
      accountId: "a",
      nextCheckAt: "2020-01-01",
      // Its turn comes just after a week.
      confirmedAt: sql`now() - interval '7 days 3 minutes'` as never,
    });
    await run({ a: { Attack: 13_034_431 } });
    expect((await getPlayer("a")).events).toHaveLength(1);
  });

  test("keeps quiet when the account changed, but not by a sync", async () => {
    // Like a name that was granted by us.
    await addPlayer("a", 2, { Attack: 13_000_000 }, { totalsDay: day(25) });
    await makeDue("a");
    await run({ a: { Attack: 13_034_431 } });
    expect(await getPlayer("a")).toMatchObject({
      attack: 13_034_431,
      events: [],
    });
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

  test("keeps quiet too when only kill counts came in since", async () => {
    await addPlayer("a", 30, { Attack: 13_000_000 }, { totalsDay: day(1) });
    await makeDue("a");
    expect(await run({ a: { Attack: 13_034_431 } })).toMatchObject({
      gained: 1,
    });
    expect((await getPlayer("a")).events).toEqual([]);
  });

  test("waits a day when kill counts came in today", async () => {
    await addPlayer("a", 3, { Attack: 100 }, { totalsDay: day(0) });
    await makeDue("a");
    expect(await run({})).toMatchObject({ asked: [], not_today: 1 });
    const { nextCheckAt } = (await getPlayer("a")).check!;
    expect(nextCheckAt!.slice(0, 10)).toBe(day(-1));
  });

  test("numbers that stayed the same count as recent from then on", async () => {
    await addPlayer("a", 9, { Attack: 13_000_000 });
    await makeDue("a");
    await run({ a: { Attack: 13_000_000 } });
    const { check, ...player } = await getPlayer("a");
    expect(player.totalsDay).toBe(day(0));
    expect(check).toMatchObject({
      ...{ raisedFrom: null, gainedAt: null },
      confirmedAt: expect.any(String),
    });
    // The next day.
    await db.update(accounts).set({
      totalsDay: day(1),
      updatedAt: sql`${accounts.updatedAt}` as unknown as string,
    });
    await makeDue("a");
    await run({ a: { Attack: 13_034_431 } });
    expect((await getPlayer("a")).events).toHaveLength(1);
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
      no_name: 1,
      name_contested: 2,
    });
    for (const id of ["less", "more", "claimed"]) {
      expect(await getPlayer(id)).toMatchObject({
        attack: 1_000,
        totalsDay: day(30),
        check: { raisedFrom: null, confirmedAt: null },
      });
    }
    const getWait = async (id: string) =>
      daysUntil((await getPlayer(id)).check!.nextCheckAt);
    // A name can be theirs again without a sync.
    expect([await getWait("less"), await getWait("claimed")]).toEqual([
      null,
      7,
    ]);
    // Opening that profile doesn't make it sooner.
    cache.set("hiscore-checks-per-minute", "60");
    await requestHiscoreCheck(db, env.KV, "claimed");
    expect(await getWait("claimed")).toBe(7);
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

  test("a sync since then makes the next one a week later", async () => {
    await addPlayer("a", 0.5);
    await makeDue("a");
    await db.update(hiscoreChecks).set({ misses: 5 });
    await run({});
    const { check } = await getPlayer("a");
    expect(check).toMatchObject({ misses: 0, checkedAt: null });
    expect(daysUntil(check!.nextCheckAt)).toBe(7);
  });

  test("the first kill counts we see are stored, but no gain", async () => {
    await addPlayer("a", 200);
    await makeDue("a");
    expect(await run({ a: {} }, { Zulrah: 900 })).toMatchObject({ same: 1 });
    expect(await getPlayer("a")).toMatchObject({
      bossRecords: { highestKillCounts: { Zulrah: 900 } },
      check: { nextCheckAt: null, gainedAt: null, raisedFrom: day(200) },
    });
  });

  test("a check that fails halfway changes nothing", async () => {
    await addPlayer("a", 3, { Attack: 13_000_000 });
    await makeDue("a");
    const level99 = { Attack: 13_034_431 };
    // The level is logged after the XP is stored.
    await db.execute(sql`alter table activities rename to activities_off`);
    try {
      expect(await run({ a: level99 })).toMatchObject({ failed: 1 });
    } finally {
      await db.execute(sql`alter table activities_off rename to activities`);
    }
    expect(await getPlayer("a")).toMatchObject({
      attack: 13_000_000,
      totalsDay: day(3),
    });
    await makeDue("a");
    expect(await run({ a: level99 })).toMatchObject({ gained: 1 });
    expect((await getPlayer("a")).events).toHaveLength(1);
  });

  test("posts for one player at a time", async () => {
    let posting = 0;
    let most = 0;
    posted.mockImplementation(async () => {
      most = Math.max(most, ++posting);
      await new Promise((resolve) => setTimeout(resolve, 400));
      posting--;
    });
    for (const id of ["a", "b", "c"])
      await addPlayer(id, 3, { Attack: 13_000_000 });
    await makeDue("a", "b", "c");
    const level99 = { Attack: 13_034_431 };
    await run({ a: level99, b: level99, c: level99 });
    posted.mockImplementation(async () => {});
    expect(posted).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
  });

  test("pauses too when the only few there were got no answer", async () => {
    for (const id of ["a", "b"]) await addPlayer(id, 9);
    await makeDue("a", "b");
    expect(await run({ a: "down", b: "down" })).toMatchObject({ isDown: true });
    await makeDue("a", "b");
    expect(await run({ a: "down", b: {} })).toMatchObject({ isDown: false });
    expect(await run({})).toMatchObject({ isDown: false, hasAnswered: false });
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
      misses: 5,
    });
    // Asked again, by someone who opens the profile: one try is enough now.
    await makeDue("a");
    await run({});
    expect((await getPlayer("a")).check!.nextCheckAt).toBeNull();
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

describe("a sync at the same time", () => {
  beforeEach(async () => {
    await addPlayer(ID, 3, { Attack: 13_000_000 }, { username: "Player" });
    await makeDue(ID);
  });
  const ID = "a".repeat(28);
  const XP_99 = { Attack: 13_034_431 };

  test("as another player, during the lookup", async () => {
    const during = () => sync(ID, { Attack: 13_000_100 }, "New name");
    expect(await run({ Player: XP_99 }, {}, during)).toMatchObject({
      synced: 1,
    });
    expect(await getPlayer(ID)).toMatchObject({
      attack: 13_000_100,
      events: [],
      check: { raisedFrom: null },
    });
    expect(posted).not.toHaveBeenCalled();
  });

  test("that started before the check gives no level twice", async () => {
    // Right after the sync read what to compare with.
    onCached = async () => {
      onCached = async () => {};
      expect(await run({ Player: XP_99 })).toMatchObject({ gained: 1 });
    };
    await sync(ID, { Attack: 13_034_500 });
    expect(await getPlayer(ID)).toMatchObject({
      attack: 13_034_500,
      events: [{ type: "level_up" }],
      check: { raisedFrom: null, activityIds: [] },
    });
    expect((await getPlayer(ID)).events).toHaveLength(1);
    expect(posted).toHaveBeenCalledOnce();
  });

  test("that agrees with an earlier check gives no level twice", async () => {
    await run({ Player: { Attack: 13_010_000 } });
    // A few days later, during the next lookup.
    await db.update(accounts).set({
      totalsDay: day(1),
      updatedAt: sql`now() - interval '3 days'` as unknown as string,
    });
    await makeDue(ID);
    let continueSync = () => {};
    const read = profileUpdates.getProfileUpdates;
    const spy = vi
      .spyOn(profileUpdates, "getProfileUpdates")
      .mockImplementationOnce(async (...args) => {
        const updates = await read(...args);
        await new Promise<void>((resolve) => (continueSync = resolve));
        return updates;
      });
    const syncing = sync(ID, { Attack: 13_034_500 });
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    await run({ Player: XP_99 });
    continueSync();
    await syncing;
    expect((await getPlayer(ID)).events).toHaveLength(1);
    expect(posted).toHaveBeenCalledOnce();
  });

  test("while the game loads doesn't hide that it was someone else", async () => {
    await run({ Player: { Attack: 20_000_000 } });
    await sync(ID, { Attack: 0 });
    expect(await getPlayer(ID)).toMatchObject({ attack: 20_000_000 });
    await sync(ID, { Attack: 13_000_100 });
    expect(await getPlayer(ID)).toMatchObject({
      attack: 13_000_100,
      events: [],
    });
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
      { accountId: "a", checkedAt: "2020-01-01", misses: 5 },
      { accountId: "b", checkedAt: `${day(1)} 00:00:00` },
    ]);
    await planHiscoreChecks(db, env.KV);
    expect(await getQueue()).toEqual(["a"]);
    expect((await getPlayer("a")).check!.misses).toBe(0);
  });

  test("opening a profile asks for a check, at most once a day", async () => {
    cache.set("hiscore-checks-per-minute", "60");
    await addPlayer("old", 200);
    await addPlayer("fresh", 0.2);
    await requestHiscoreCheck(db, env.KV, "OLD");
    await requestHiscoreCheck(db, env.KV, "fresh");
    expect(await getQueue()).toEqual(["old"]);
    // They synced after they were given up on.
    await db
      .update(hiscoreChecks)
      .set({ nextCheckAt: null, misses: 5, checkedAt: "2020-01-01" });
    await requestHiscoreCheck(db, env.KV, "old");
    expect((await getPlayer("old")).check!.misses).toBe(0);
    await db
      .update(hiscoreChecks)
      .set({ nextCheckAt: null, checkedAt: sql`now()` as unknown as string });
    await requestHiscoreCheck(db, env.KV, "old");
    expect(await getQueue()).toEqual([]);
  });
});

const level = (level: number) => ({
  type: "level_up" as const,
  data: { name: "Attack", level },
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
    settleRaised(db, "a", synced);

  test("has no XP at all in a skill they got", async () => {
    // Mining and Attack went up since, but they never cooked.
    const synced = { Attack: 9_100, Mining: 2_500, Cooking: 0 };
    expect(await settle(synced)).toBe(true);
    expect((await getPlayer("a")).attack).toBe(1_000);
  });

  test("knows when another sync settled it", async () => {
    expect(await settle({ Attack: 1_200, Mining: 2_000 })).toBe(true);
    // Nothing is taken back twice, but the stored numbers did change.
    await savePlayerSkills(db as never, "a", [{ name: "Attack", xp: 1_200 }]);
    expect(await settle({ Attack: 1_100, Mining: 2_000 })).toBe(true);
    expect((await getPlayer("a")).attack).toBe(1_200);
  });

  test("says nothing when the game is still loading", async () => {
    expect(await settle({ Attack: 0, Mining: 0 })).toBe(false);
  });

  test("until then, a name is judged by what they synced", async () => {
    expect(await getSyncedSkills(db, "a")).toEqual([
      { name: "Attack", xp: 1_000 },
      { name: "Mining", xp: 2_000 },
    ]);
  });

  test("agrees, so everything stays", async () => {
    expect(await settle({ Attack: 9_100, Mining: 2_000, Cooking: 500 })).toBe(
      true,
    );
    expect(await getPlayer("a")).toMatchObject({
      attack: 9_000,
      check: { raisedFrom: null },
    });
  });

  test("has less, so it was someone else and their numbers go", async () => {
    // From before, or by the player in the meantime.
    await addActivities(db, { accountId: "a", activities: [level(50)] });
    const activityIds = await addActivities(db, {
      ...{ accountId: "a", activities: [level(99)] },
    });
    await db.update(hiscoreChecks).set({ activityIds });
    // They got one more kill, and told us with a command.
    await db.update(bossRecords).set({ killCounts: { zulrah: 11 } });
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
      bossRecords: { highestKillCounts: { Zulrah: 11 } },
      check: { raisedFrom: null, activityIds: [] },
    });
    // What the hiscores logged goes too, and nothing else.
    expect(player.events).toEqual([level(50)]);
    const months = await db
      .select()
      .from(playerHistory)
      .where(eq(playerHistory.accountId, "a"));
    expect(months.flatMap((month) => month.totals)).toEqual([1_000, 2_000, 10]);
  });
});
