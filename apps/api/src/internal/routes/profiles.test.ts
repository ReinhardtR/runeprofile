import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";

import * as schema from "@runeprofile/db";
import {
  COLLECTION_LOG_ITEM_IDS,
  placeholderUsername,
} from "@runeprofile/runescape";

import { profilesRouter } from "~/internal/routes/profiles";

const mocks = vi.hoisted(() => ({
  db: undefined as unknown,
  send: vi.fn(async () => {}),
}));
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<object>()),
  drizzle: () => mocks.db,
}));
vi.mock("~/internal/discord/messages/send", () => ({
  sendActivityMessages: mocks.send,
}));

const MIGRATIONS = path.resolve(
  import.meta.dirname,
  "../../../../../packages/db/drizzle",
);
const client = new PGlite();
mocks.db = pgliteDrizzle(client, { schema, casing: "snake_case" });

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (!file.endsWith(".sql")) continue;
    await client.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
}, 30_000);

const fetchMock = vi.fn();
beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock.mockReset());
  mocks.send.mockClear();
  await client.exec("TRUNCATE accounts CASCADE");
});
afterEach(() => vi.unstubAllGlobals());

const store = {
  get: async () => null,
  put: async () => {},
  delete: async () => {},
};
const env = { KV: store, BUCKET: store } as unknown as Env;

const ME = "a".repeat(28);
const HOLDER = "b".repeat(28);

/** Answers without waiting for the background work, which it hands back. */
async function post(path: string, body: object) {
  const background: Promise<unknown>[] = [];
  const response = await profilesRouter.request(
    path,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: ME, ...body }),
    },
    env,
    {
      waitUntil: (promise: Promise<unknown>) => background.push(promise),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
  );
  return { status: response.status, background: Promise.all(background) };
}

const sync = (body: object = {}) =>
  post("/", {
    username: "Me",
    accountType: 0,
    achievementDiaryTiers: [],
    items: {},
    quests: {},
    skills: { Attack: 1_000_000 },
    ...body,
  });

const names = async (id: string) =>
  (
    await client.query<{ username: string; pending_username: string | null }>(
      "SELECT username, pending_username FROM accounts WHERE id = $1",
      [id],
    )
  ).rows[0];

/** Someone who stopped playing two days ago still holds the name "Wanted". */
const addIdleHolder = () =>
  client.exec(`
    INSERT INTO accounts (id, username, account_type, updated_at)
      VALUES ('${HOLDER}', 'Wanted', 0, now() - interval '2 days');
    INSERT INTO player_skills (account_id, xp) VALUES ('${HOLDER}', '{9000000}');
  `);

test("a sync logs the KC milestones it passed", async () => {
  await sync({ killCounts: { zulrah: 499 } });
  const { status, background } = await sync({ killCounts: { zulrah: 500 } });
  await background;

  expect(status).toBe(200);
  expect(mocks.send).toHaveBeenCalledOnce();
  const { rows } = await client.query("SELECT type, data FROM activities");
  expect(rows).toEqual([
    { type: "kc_milestone", data: { boss: "Zulrah", kc: 500 } },
  ]);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a sync with more XP than the game allows is refused", async () => {
  const tooMuch = await sync({ skills: { Attack: 200_000_001 } });
  expect(tooMuch.status).toBe(400);
  expect(await names(ME)).toBeUndefined();

  const maxed = await sync({ skills: { Attack: 200_000_000 } });
  await maxed.background;
  expect(maxed.status).toBe(200);
});

test("a force resync only hides what the next sync corrects", async () => {
  const items = (ids: number[]) => Object.fromEntries(ids.map((id) => [id, 1]));
  const log = COLLECTION_LOG_ITEM_IDS.slice(0, 40);
  const wrong = COLLECTION_LOG_ITEM_IDS[50]!;
  const activities = async () =>
    (
      await client.query<{ data: object }>("SELECT data FROM activities")
    ).rows.map((row) => row.data);
  const resync = async () =>
    (
      await client.query(
        "SELECT force_resync, force_resync_items FROM accounts",
      )
    ).rows[0];

  await sync({
    skills: { Attack: 13_034_431, Magic: 1_000 },
    items: items([...log.slice(0, 30), wrong]),
  });
  await client.exec(
    "UPDATE accounts SET force_resync = true, force_resync_items = true",
  );

  // Lower Attack, and Magic passes level 50 while we weren't looking.
  await sync({ skills: { Attack: 1_000, Magic: 110_000 } });
  expect(
    (
      await client.query(
        "SELECT xp[1] AS attack, xp[16] AS magic FROM player_skills",
      )
    ).rows,
  ).toEqual([{ attack: 1_000, magic: 110_000 }]);
  expect(await activities()).toEqual([]);
  expect(await resync()).toEqual({
    force_resync: false,
    force_resync_items: true,
  });

  // From here on it's real progress again, also before the items came in.
  await sync({ skills: { Attack: 1_000, Magic: 280_000 } });
  const magic = { name: "Magic", level: 60 };
  expect(await activities()).toEqual([magic]);

  // The complete log takes out the wrong item. The ones it adds can be old.
  await sync({ skills: { Attack: 15_000 }, items: items(log) });
  const attack = { name: "Attack", level: 30 };
  expect(await activities()).toEqual([magic, attack]);
  const { rows } = await client.query<{ id: number }>(
    "SELECT unnest(ids) AS id FROM player_items",
  );
  expect(rows.map((row) => row.id).sort()).toEqual([...log].sort());
  expect(await resync()).toEqual({
    force_resync: false,
    force_resync_items: false,
  });
});

const stored = async () => {
  const [diaries, varps, records] = await Promise.all([
    client.query("SELECT tiers, counts FROM player_diaries"),
    client.query("SELECT varps FROM combat_achievement_varps"),
    client.query("SELECT kill_counts FROM boss_records"),
  ]);
  return [diaries.rows, varps.rows, records.rows];
};

test("client variables are stored the same as the fields they replace", async () => {
  const old = await sync({
    achievementDiaryTiers: [{ areaId: 0, tierIndex: 1, completedCount: 19 }],
    combatAchievementVarps: { 3116: -5 },
    killCounts: { zulrah: 10, "tormented demon": 2073 },
  });
  await old.background;
  const expected = await stored();
  expect(expected).toEqual([
    [{ tiers: [1], counts: [19] }],
    [{ varps: { 3116: -5 } }],
    [{ kill_counts: { zulrah: 10, "tormented demon": 2073 } }],
  ]);

  await client.exec("TRUNCATE accounts CASCADE");
  const { status, background } = await sync({
    achievementDiaryTiers: undefined,
    killCounts: { zulrah: 10 },
    varps: { 3116: -5, 4240: 2073 },
    varbits: { 6288: 19 },
  });
  await background;
  expect(status).toBe(200);
  expect(await stored()).toEqual(expected);
});

test("a sync without kill counts asks the hiscores, without waiting", async () => {
  let answer!: (response: Response) => void;
  fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));

  const { status, background } = await sync();
  expect(status).toBe(200);
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  answer(
    Response.json({
      skills: [{ name: "Attack", xp: 1_000_000 }],
      activities: [{ name: "Zulrah", score: 450 }],
    }),
  );
  await background;

  const { rows } = await client.query(
    "SELECT highest_kill_counts FROM boss_records",
  );
  expect(rows).toEqual([{ highest_kill_counts: { Zulrah: 450 } }]);
});

// So that only the name check asks the hiscores
const PLUGIN_KCS = { killCounts: { zulrah: 5 } };

test("a sync for a taken name does not wait for the hiscores", async () => {
  await addIdleHolder();
  await (
    await sync(PLUGIN_KCS)
  ).background;
  let answer!: (response: Response) => void;
  fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));

  // Resolves while the hiscores have yet to answer
  const { status, background } = await sync({
    ...PLUGIN_KCS,
    username: "Wanted",
    skills: { Attack: 1_000_001 },
  });
  expect(status).toBe(200);
  expect(await names(ME)).toEqual({
    username: "Me",
    pending_username: "Wanted",
  });
  const { rows } = await client.query(
    `SELECT xp[1] AS xp FROM player_skills WHERE account_id = '${ME}'`,
  );
  expect(rows).toEqual([{ xp: 1_000_001 }]);

  // The name follows once they show it is ours
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
  answer(Response.json({ skills: [{ name: "Attack", xp: 1_000_001 }] }));
  await background;
  expect(await names(ME)).toEqual({
    username: "Wanted",
    pending_username: null,
  });
  expect((await names(HOLDER))!.username).not.toBe("Wanted");
});

test("a sync for a taken name survives a failing hiscores", async () => {
  await addIdleHolder();
  fetchMock.mockRejectedValue(new Error("down"));

  const { status, background } = await sync({
    ...PLUGIN_KCS,
    username: "Wanted",
  });
  await background;

  expect(status).toBe(200);
  expect(fetchMock).toHaveBeenCalledOnce();
  expect((await names(ME))!.pending_username).toBe("Wanted");
  expect((await names(HOLDER))!.username).toBe("Wanted");
});

test("a late answer does not undo a newer name", async () => {
  await addIdleHolder();
  await (
    await sync(PLUGIN_KCS)
  ).background;
  let answer!: (response: Response) => void;
  fetchMock.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  const { background } = await sync({ ...PLUGIN_KCS, username: "Wanted" });
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

  await (
    await sync({ ...PLUGIN_KCS, username: "Newer" })
  ).background;
  answer(Response.json({ skills: [{ name: "Attack", xp: 1_000_000 }] }));
  await background;

  expect(await names(ME)).toEqual({
    username: "Newer",
    pending_username: null,
  });
  expect((await names(HOLDER))!.username).toBe("Wanted");
});

const getHistory = async () =>
  (
    await client.query<object>(
      "SELECT month::text, days, metrics, totals FROM player_history",
    )
  ).rows;
/** As if everything stored so far came in on this day. */
const moveLastSyncTo = (day: string) =>
  client.exec(
    `UPDATE accounts SET totals_day = '${day}', updated_at = '${day} 12:00'`,
  );
const [ATTACK, ZULRAH] = [1, 173];

test("the first sync of a day records what the player ended the last one with", async () => {
  await (
    await sync({ killCounts: { zulrah: 5 } })
  ).background;
  await (
    await sync({ killCounts: { zulrah: 6 }, skills: { Attack: 1_100_000 } })
  ).background;
  // Today isn't over yet.
  expect(await getHistory()).toEqual([]);

  await moveLastSyncTo("2026-10-07");
  for (const zulrah of [9, 10]) {
    await (
      await sync({ killCounts: { zulrah }, skills: { Attack: 1_500_000 } })
    ).background;
  }

  expect(await getHistory()).toEqual([
    {
      month: "2026-10-01",
      days: [7, 7],
      metrics: [ATTACK, ZULRAH],
      totals: [1_100_000, 6],
    },
  ]);
});

test("a profile from before the history starts at its last update", async () => {
  await (
    await sync({ killCounts: { zulrah: 5 } })
  ).background;
  await client.exec(`
    UPDATE accounts SET totals_day = NULL, updated_at = '2026-10-07 23:59';
    UPDATE boss_records SET highest_kill_counts = NULL;
  `);
  await (
    await sync({ killCounts: { zulrah: 6 } })
  ).background;

  expect(await getHistory()).toMatchObject([
    { month: "2026-10-01", days: [7, 7], totals: [1_000_000, 5] },
  ]);
});

test("kill counts sent on their own don't end up on an earlier day", async () => {
  await (
    await sync({ killCounts: { zulrah: 5 } })
  ).background;
  await moveLastSyncTo("2026-10-07");
  for (const zulrah of [8, 9]) {
    const { status } = await post("/boss-records", { killCounts: { zulrah } });
    expect(status).toBe(200);
  }

  expect(await getHistory()).toMatchObject([
    { days: [7, 7], totals: [1_000_000, 5] },
  ]);
  // They are no sync.
  const { rows } = await client.query<{ day: string }>(
    "SELECT updated_at::date::text AS day FROM accounts",
  );
  expect(rows).toEqual([{ day: "2026-10-07" }]);

  await moveLastSyncTo("2026-10-08");
  await (
    await sync({ killCounts: { zulrah: 9 } })
  ).background;
  expect(await getHistory()).toEqual([
    {
      month: "2026-10-01",
      days: [7, 7, 8],
      metrics: [ATTACK, ZULRAH, ZULRAH],
      totals: [1_000_000, 5, 9],
    },
  ]);
});

test("editing a profile doesn't move its last day", async () => {
  await (
    await sync({ killCounts: { zulrah: 5 } })
  ).background;
  await moveLastSyncTo("2026-10-07");
  await client.exec("UPDATE accounts SET updated_at = now()");
  await (
    await sync({ killCounts: { zulrah: 6 } })
  ).background;

  expect(await getHistory()).toMatchObject([{ days: [7, 7] }]);
});

test("a sync survives losing its history", async () => {
  await (
    await sync(PLUGIN_KCS)
  ).background;
  await moveLastSyncTo("2026-10-07");
  await client.exec("ALTER TABLE player_history RENAME TO gone");
  try {
    const { status, background } = await sync({
      ...PLUGIN_KCS,
      skills: { Attack: 1_500_000 },
    });
    await background;
    expect(status).toBe(200);
  } finally {
    await client.exec("ALTER TABLE gone RENAME TO player_history");
  }
  const { rows } = await client.query("SELECT xp[1] AS xp FROM player_skills");
  expect(rows).toEqual([{ xp: 1_500_000 }]);
});

const getNameChanges = async (id: string) =>
  (
    await client.query<{ change: string }>(
      `SELECT old_name || ' > ' || new_name AS change FROM name_changes
        WHERE account_id = $1 ORDER BY changed_at`,
      [id],
    )
  ).rows.map((row) => row.change);

const syncAs = async (username: string, id = ME) => {
  const { status, background } = await sync({ ...PLUGIN_KCS, id, username });
  await background;
  return status;
};

test("remembers a new name once", async () => {
  for (const name of ["Me", "me", "Newer", "Newer", "Me"]) await syncAs(name);
  expect(await getNameChanges(ME)).toEqual(["me > Newer", "Newer > Me"]);
});

test("a sync that was overtaken doesn't repeat the new name", async () => {
  await syncAs("Me");
  await Promise.all([syncAs("Newer"), syncAs("Newer")]);
  expect(await getNameChanges(ME)).toEqual(["Me > Newer"]);
});

test("remembers the new name of a profile from before we kept track", async () => {
  await syncAs("Me");
  await client.exec("UPDATE accounts SET reported_name = NULL");
  await syncAs("Newer");
  expect(await getNameChanges(ME)).toEqual(["Me > Newer"]);

  // Their last name was one someone else still had.
  await client.exec(
    "UPDATE accounts SET reported_name = NULL, pending_username = 'Wanted'",
  );
  await syncAs("Newest");
  expect(await getNameChanges(ME)).toEqual(["Me > Newer", "Wanted > Newest"]);
});

test("doesn't take a placeholder for a name", async () => {
  await syncAs("Me");
  await client.exec(
    `UPDATE accounts SET reported_name = NULL, username = '${placeholderUsername()}'`,
  );
  await syncAs("Back Again");
  expect(await getNameChanges(ME)).toEqual([]);
});

test("remembers a name someone else still has, and the next one of who lost it", async () => {
  fetchMock.mockRejectedValue(new Error("down"));
  await syncAs("Wanted", HOLDER);
  for (const name of ["Me", "Wanted", "Wanted"]) await syncAs(name);
  expect((await names(ME))!.pending_username).toBe("Wanted");
  expect(await getNameChanges(ME)).toEqual(["Me > Wanted"]);

  // Too long ago now to still be theirs.
  await client.exec(
    `UPDATE accounts SET updated_at = now() - interval '60 days' WHERE id = '${HOLDER}'`,
  );
  await syncAs("Wanted");
  expect((await names(ME))!.username).toBe("Wanted");
  expect((await names(HOLDER))!.username).not.toBe("Wanted");

  await syncAs("Back Again", HOLDER);
  expect(await getNameChanges(ME)).toEqual(["Me > Wanted"]);
  expect(await getNameChanges(HOLDER)).toEqual(["Wanted > Back Again"]);
});

test("a sync that fails doesn't lose the new name", async () => {
  fetchMock.mockRejectedValue(new Error("down"));
  await syncAs("Wanted", HOLDER);
  await syncAs("Me");
  await client.exec(`
    UPDATE accounts SET updated_at = now() - interval '60 days' WHERE id = '${HOLDER}';
    ALTER TABLE accounts ADD CONSTRAINT broken CHECK (group_name <> 'broken');
  `);
  try {
    const { status } = await sync({ username: "Wanted", groupName: "broken" });
    expect(status).toBe(500);
  } finally {
    await client.exec("ALTER TABLE accounts DROP CONSTRAINT broken");
  }
  // The name moved before it failed.
  expect((await names(ME))!.username).toBe("Wanted");
  expect(await getNameChanges(ME)).toEqual([]);

  await syncAs("Wanted");
  expect(await getNameChanges(ME)).toEqual(["Me > Wanted"]);
});

test("a drop request that arrives twice is stored and posted once", async () => {
  await sync();
  await client.exec("UPDATE accounts SET clan_name = 'The Pax'");
  const drop = (itemId: number) => ({
    type: "valuable_drop",
    data: { itemId, value: 5_000_000 },
  });
  const drops = async (body: object) => {
    mocks.send.mockClear();
    const { status, background } = await post("/activities", body);
    await background;
    const count = async (table: string) =>
      (
        await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${table}`,
        )
      ).rows[0]!.n;
    return {
      status,
      stored: await count("activities"),
      inClan: await count("clan_activities"),
      posts: mocks.send.mock.calls.length,
    };
  };

  // Two of the same item in one kill are two drops
  const kill = {
    activities: [drop(24777), drop(24777)],
    requestId: "7f1f6a0e-2f0e-4c39-9d8b-0d8a3f1f3c11",
  };
  const once = { status: 200, stored: 2, inClan: 2, posts: 1 };
  expect(await drops(kill)).toEqual(once);
  expect(await drops(kill)).toEqual({ ...once, posts: 0 });

  // The same loot from the next kill is new
  expect(
    await drops({
      ...kill,
      requestId: "7f1f6a0e-2f0e-4c39-9d8b-0d8a3f1f3c12",
    }),
  ).toEqual({ status: 200, stored: 4, inClan: 4, posts: 1 });

  // Older plugin versions send no id
  const old = { activities: [drop(24777)] };
  expect((await drops(old)).stored).toBe(5);
  expect((await drops(old)).stored).toBe(6);

  // Another player can't take the ids of this request
  await client.exec(
    `INSERT INTO accounts (id, username, account_type) VALUES ('${HOLDER}', 'Other', 0)`,
  );
  expect((await drops({ ...kill, id: HOLDER })).stored).toBe(8);

  // The plugin deletes a drop by its id, which has to be a UUID
  const { rows } = await client.query<{ id: string }>(
    "SELECT id FROM activities",
  );
  for (const { id } of rows) expect(z.string().uuid().parse(id)).toBe(id);
});
