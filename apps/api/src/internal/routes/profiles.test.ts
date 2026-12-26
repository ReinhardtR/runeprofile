import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";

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
async function sync(body: object = {}) {
  const background: Promise<unknown>[] = [];
  const response = await profilesRouter.request(
    "/",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: ME,
        username: "Me",
        accountType: 0,
        achievementDiaryTiers: [],
        items: {},
        quests: {},
        skills: { Attack: 1_000_000 },
        ...body,
      }),
    },
    env,
    {
      waitUntil: (promise: Promise<unknown>) => background.push(promise),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
  );
  return { status: response.status, background: Promise.all(background) };
}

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
    INSERT INTO skills (account_id, name, xp) VALUES ('${HOLDER}', 'Attack', 9000000);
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
    `SELECT xp FROM skills WHERE account_id = '${ME}'`,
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
