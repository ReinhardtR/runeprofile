import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { beforeAll, expect, test, vi } from "vitest";

import * as schema from "@runeprofile/db";
import {
  ActivityEventTypeSchema,
  COLLECTION_LOG_ITEMS,
  TRACKED_ITEM_NAMES,
} from "@runeprofile/runescape";

import { publicApiV1 } from "~/public/v1";

const db = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<typeof import("@runeprofile/db")>()),
  drizzle: () => db,
}));

const ALICE = "a".repeat(28);
const BOB = "b".repeat(28);
const ZULRAH_PET = 12921;
const TWISTED_BOW = 20997;
const LOGO = `${"0".repeat(36)}.png`;
/** Can drop, but isn't in the collection log. */
const OTHER_DROP = Number(
  Object.keys(TRACKED_ITEM_NAMES).find((id) => !COLLECTION_LOG_ITEMS[+id]),
);

const kv = new Map<string, string>();
const files = new Map([["alice", "glTF-alice"]]);
const limit = vi.fn(async () => ({ success: true }));
const env = {
  V1_RATE_LIMIT: { limit },
  KV: {
    get: async (key: string) => JSON.parse(kv.get(key) ?? "null"),
    put: async (key: string, value: string) => void kv.set(key, value),
  },
  BUCKET: {
    get: async (key: string, { onlyIf }: { onlyIf: Headers }) => {
      const body = files.get(key);
      if (!body) return null;
      const meta = {
        httpEtag: '"1"',
        httpMetadata: { contentType: "model/gltf-binary" },
      };
      return onlyIf.get("if-none-match") === '"1"' ? meta : { ...meta, body };
    },
  },
} as unknown as Env;

const send = (url: string, headers: Record<string, string> = {}) =>
  publicApiV1.request(
    `https://api.example.com${url}`,
    { headers: { "cf-connecting-ip": "1.1.1.1", ...headers } },
    env,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );

async function get(url: string) {
  const response = await send(url);
  const text = await response.text();
  expect(text).not.toContain(ALICE);
  expect(text).not.toContain(BOB);
  expect(text).not.toContain("perks");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: JSON.parse(text) as any };
}

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

beforeAll(async () => {
  await migrate(db, {
    migrationsFolder: path.resolve(
      import.meta.dirname,
      "../../../../../packages/db/drizzle",
    ),
  });
  const shared = {
    groupName: "The Duo",
    clanName: "Clan",
    clanIcon: 1,
    clanTitle: "Owner",
  };
  await db.insert(schema.accounts).values([
    { ...shared, id: ALICE, username: "Alice", accountType: 4, clanRank: 126 },
    { ...shared, id: BOB, username: "Bob", accountType: 4, clanRank: 1 },
  ]);
  await db.insert(schema.supporters).values({
    accountId: ALICE,
    isEarlySupporter: true,
    hasFreeClanPerks: true,
  });
  await db.insert(schema.clanPages).values({
    accountId: ALICE,
    clanName: "Clan",
    status: "approved",
    logo: LOGO,
    links: { discord: "https://discord.gg/x" },
  });
  await db.insert(schema.bossRecords).values({
    accountId: ALICE,
    killCounts: { "hunter rumours": 12, "rude name": 5 },
    personalBests: {
      zulrah: 55.2,
      "rude name": 1,
      nightmare: 1000,
      "nightmare 3 players": 900,
    },
  });
  await db
    .insert(schema.combatAchievementVarps)
    .values({ accountId: ALICE, varps: {} });
  const loggedAt = "2026-01-01 00:00:00";
  await db.insert(schema.playerItems).values([
    {
      accountId: ALICE,
      ids: [ZULRAH_PET, TWISTED_BOW],
      quantities: [1, 2],
      loggedAt: [loggedAt, loggedAt],
    },
    {
      accountId: BOB,
      ids: [TWISTED_BOW],
      quantities: [1],
      loggedAt: [loggedAt],
    },
  ]);

  const events = [
    [ALICE, "new_item_obtained", { itemId: ZULRAH_PET }],
    [BOB, "new_item_obtained", { itemId: TWISTED_BOW }],
    [ALICE, "valuable_drop", { itemId: OTHER_DROP, value: 5_000_000 }],
    [BOB, "combat_achievement_task_completed", { taskIndex: 0 }],
    [ALICE, "level_up", { name: "Attack", level: 99 }],
  ] as const;
  const syncedAt = new Date(Date.now() - 60_000)
    .toISOString()
    .replace("Z", "758");
  for (const [i, [accountId, type, data]] of events.entries()) {
    // All from one sync, so at the very same microsecond.
    const createdAt = syncedAt;
    await db
      .insert(schema.activities)
      .values({ id: uuid(i), accountId, type, data, createdAt } as never);
    await db.insert(schema.clanActivities).values({
      activityId: uuid(i),
      clanName: "clan",
      activityType: type,
      createdAt,
    });
  }
}, 30_000);

test("personal bests and kill counts, without the names we don't know", async () => {
  const bests = await get("/accounts/alice/personal-bests");
  expect(bests.body.data).toEqual([
    expect.objectContaining({ page: "The Nightmare", seconds: 900 }),
    expect.objectContaining({ page: "Zulrah", seconds: 55.2 }),
  ]);
  const counts = await get("/accounts/alice/kill-counts");
  expect(counts.body.data).toEqual([expect.objectContaining({ count: 12 })]);
  expect((await get("/accounts/bob/personal-bests")).body).toEqual({
    data: [],
    tables: [],
  });
  expect((await get("/accounts/nobody/kill-counts")).status).toBe(404);
});

test("collection log pages have the counters of the in-game page", async () => {
  const log = "/accounts/alice/collection-log";
  const page = await get(`${log}/bosses/zulrah`);
  expect(page.body.counters).toEqual([
    { label: expect.any(String), type: "kc", value: null },
    { label: expect.any(String), type: "pb", value: 55.2 },
  ]);
  const inTabs = [
    (await get(`${log}/bosses`)).body,
    (await get(log)).body.tabs[0],
    (await get("/accounts/alice/full")).body.collectionLog.tabs[0],
  ];
  for (const tab of inTabs) expect(tab.pages).toContainEqual(page.body);
});

test("a counter takes the fastest time of any team size, like the personal bests", async () => {
  const { body } = await get(
    "/accounts/alice/collection-log/bosses/the%20nightmare",
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const times = body.counters.map((c: any) => c.type === "pb" && c.value);
  expect(times).toContain(900);
});

test("combat achievement points are null while unknown", async () => {
  const progress = { combatAchievementPoints: 0 };
  expect((await get("/accounts/alice")).body).toMatchObject(progress);
  const full = await get("/accounts/alice/full");
  expect(full.body).toMatchObject(progress);
  expect(full.body.personalBests).toHaveLength(2);
  expect(full.body.killCounts).toHaveLength(1);
  expect((await get("/accounts/bob")).body.combatAchievementPoints).toBeNull();
  expect(
    (await get("/accounts/bob/combat-achievements")).body.totalPoints,
  ).toBeNull();
});

test("a group and its collection log", async () => {
  const group = await get("/groups/the%20duo");
  expect(group.body.name).toBe("The Duo");
  expect(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    group.body.members.map((m: any) => [m.username, m.collectionLog.obtained]),
  ).toEqual([
    ["Alice", 2],
    ["Bob", 1],
  ]);
  const log = await get("/groups/the%20duo/collection-log");
  expect(log.body.obtained).toBe(2);
  expect(log.body.items).toContainEqual({
    id: TWISTED_BOW,
    name: "Twisted bow",
    quantity: 3,
    members: [
      { username: "Alice", quantity: 2 },
      { username: "Bob", quantity: 1 },
    ],
  });
  for (const route of ["", "/collection-log", "/activities"]) {
    expect((await get(`/groups/none${route}`)).status).toBe(404);
  }
});

test("a group's activities page both ways", async () => {
  const feed = "/groups/the%20duo/activities?limit=2";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const types = (page: any) => page.body.activities.map((a: any) => a.type);

  const first = await get(feed);
  expect(types(first)).toEqual([
    "level_up",
    "combat_achievement_task_completed",
  ]);
  expect(first.body).toMatchObject({ hasMore: true, hasPrev: false });
  const second = await get(`${feed}&cursor=${first.body.nextCursor}`);
  expect(types(second)).toEqual(["valuable_drop", "new_item_obtained"]);
  const third = await get(`${feed}&cursor=${second.body.nextCursor}`);
  expect(types(third)).toEqual(["new_item_obtained"]);
  expect(third.body.hasMore).toBe(false);
  const back = await get(
    `${feed}&direction=prev&cursor=${second.body.prevCursor}`,
  );
  expect(back.body.activities).toEqual(first.body.activities);
  const nearest = await get(
    `${feed}&direction=prev&cursor=${third.body.prevCursor}`,
  );
  expect(nearest.body.activities).toEqual(second.body.activities);
  const drops = await get(`${feed}&activityTypes=valuable_drop`);
  expect(types(drops)).toEqual(["valuable_drop"]);
});

test("every feed goes back to the page right before", async () => {
  for (const [url, list] of [
    ["/accounts/alice/activities?limit=1", "activities"],
    ["/clans/clan/activities?limit=1", "activities"],
  ] as const) {
    const pages = [await get(url)];
    for (let i = 0; i < 2; i++) {
      pages.push(await get(`${url}&cursor=${pages[i]!.body.nextCursor}`));
    }
    const back = await get(
      `${url}&direction=prev&cursor=${pages[2]!.body.prevCursor}`,
    );
    expect(back.body[list]).toEqual(pages[1]!.body[list]);
  }
});

test("a clan's members go back to the page right before", async () => {
  const extra = ["Cat", "Dan"].map((username, i) => ({
    id: username.repeat(10).slice(0, 28),
    username,
    accountType: 0,
    clanName: "Big",
    clanRank: 10 - i,
    clanIcon: 1,
    clanTitle: "Member",
  }));
  await db
    .insert(schema.accounts)
    .values([
      ...extra,
      { ...extra[0]!, id: "e".repeat(28), username: "Eve", clanRank: 1 },
    ]);
  const third = await get("/clans/big?limit=1&cursor=r-9_u-Dan");
  expect(third.body.members[0].username).toBe("Eve");
  const back = await get(
    `/clans/big?limit=1&direction=prev&cursor=${third.body.prevCursor}`,
  );
  expect(back.body.members[0].username).toBe("Dan");
});

test("valuable drops outside the collection log have a name", async () => {
  const { body } = await get(
    "/accounts/alice/activities?activityTypes=valuable_drop",
  );
  expect(body.activities[0].enriched.itemName).toBe(
    TRACKED_ITEM_NAMES[OTHER_DROP],
  );
});

test("a clan's page and highlights", async () => {
  expect((await get("/clans/clan")).body.page).toEqual({
    logoUrl: `https://api.example.com/clan-images/${LOGO}`,
    bannerUrl: null,
    links: { discord: "https://discord.gg/x" },
  });
  const { body } = await get("/clans/clan/highlights");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const byKind = new Map(body.data.map((h: any) => [h.kind, h]));
  expect(byKind.get("biggest_drop")).toMatchObject({
    member: { username: "Alice" },
    item: { id: OTHER_DROP, name: TRACKED_ITEM_NAMES[OTHER_DROP] },
    value: 5_000_000,
  });
  expect(byKind.get("new_pet")).toMatchObject({ item: { id: ZULRAH_PET } });
  expect(byKind.get("most_log_slots")).toHaveProperty("items");

  const cached = kv.size;
  expect((await get("/clans/made-up/highlights")).status).toBe(404);
  expect(kv.size).toBe(cached);
});

test("drop rates", async () => {
  const all = await get("/drop-rates");
  expect(all.body.data.length).toBeGreaterThan(500);
  expect(JSON.stringify(all.body)).not.toContain("killCount");
  const one = await get(`/drop-rates/${ZULRAH_PET}`);
  expect(all.body.data).toContainEqual(one.body);
  expect((await get("/drop-rates/1")).status).toBe(404);
  expect((await get("/drop-rates/abc")).status).toBe(400);
});

test("models are served as files to any website", async () => {
  const model = await send("/accounts/Alice/model");
  expect(await model.text()).toBe("glTF-alice");
  expect(model.headers.get("content-type")).toBe("model/gltf-binary");
  expect(model.headers.get("access-control-allow-origin")).toBe("*");
  const same = await send("/accounts/Alice/model", { "if-none-match": '"1"' });
  expect(same.status).toBe(304);
  expect((await get("/accounts/alice/model/pet")).status).toBe(404);
  expect((await get("/accounts/bob/model")).status).toBe(404);
});

test("the new paths are rate limited", async () => {
  for (const url of ["/groups/the%20duo", "/drop-rates", "/drop-rates/1"]) {
    limit.mockResolvedValueOnce({ success: false });
    expect((await get(url)).status).toBe(429);
  }
});

test("the docs list every activity type", async () => {
  const { body } = await get("/openapi.json");
  const { schemas } = body.components;
  for (const type of ActivityEventTypeSchema.options) {
    expect(JSON.stringify(schemas)).toContain(`"enum":["${type}"]`);
  }
  expect(body.paths).toHaveProperty(["/accounts/{username}/model"]);
});
