import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";

import * as schema from "@runeprofile/db";
import {
  Database,
  accounts,
  activities,
  bans,
  profileTokens,
  refusedProfiles,
} from "@runeprofile/db";
import {
  QUESTS,
  QuestState,
  SKILLS,
  isPlaceholderUsername,
} from "@runeprofile/runescape";

import { customizeRouter } from "~/internal/routes/customize";
import { profilesRouter } from "~/internal/routes/profiles";
import { assertNotBanned, banAccount } from "~/lib/bans/bans";
import { getFakeSign } from "~/lib/bans/fake-profiles";
import { getClanActivities } from "~/lib/clan/get-clan-activities";
import { errorHandler, newRouter } from "~/lib/helpers";
import * as profileUpdates from "~/lib/profiles/get-profile-updates";
import { searchProfiles } from "~/lib/profiles/search-profiles";

const { getProfileUpdates } = profileUpdates;

const mocks = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<object>()),
  drizzle: () => mocks.db,
}));
vi.mock("~/internal/discord/messages/send", () => ({
  sendActivityMessages: async () => {},
}));

const MIGRATIONS = path.resolve(
  import.meta.dirname,
  "../../../../../packages/db/drizzle",
);
const client = new PGlite();
mocks.db = pgliteDrizzle(client, { schema, casing: "snake_case" });
const db = mocks.db as Database;

beforeAll(async () => {
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (!file.endsWith(".sql")) continue;
    await client.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
  }
}, 30_000);

/** What the hiscores answer for the name: skills, nothing, or an outage. */
let hiscores: Record<string, number> | null | "down";
type Embed = {
  title: string;
  description?: string;
  fields: { name: string; value: string }[];
};
let news: string[];
let lastNews: Embed;
const files = new Map<string, string>();

beforeEach(async () => {
  hiscores = null;
  news = [];
  files.clear();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "https://webhook.test") {
      lastNews = JSON.parse(String(init?.body)).embeds[0];
      news.push(lastNews.title);
      return new Response(null, { status: 204 });
    }
    expect(url).toContain("hiscore_oldschool");
    if (hiscores === "down") return new Response("", { status: 503 });
    if (!hiscores) return new Response("", { status: 404 });
    const skills = Object.entries(hiscores).map(([name, xp]) => ({ name, xp }));
    return Response.json({ skills, activities: [] });
  });
  await client.exec("TRUNCATE accounts, bans, refused_profiles CASCADE");
});
afterEach(() => vi.unstubAllGlobals());

const env = {
  KV: { get: async () => null, put: async () => {}, delete: async () => {} },
  BUCKET: {
    get: async (key: string) =>
      files.has(key) ? { arrayBuffer: async () => files.get(key) } : null,
    put: async (key: string, value: string) => void files.set(key, value),
    delete: async (key: string) => void files.delete(key),
  },
  CUSTOMIZE_RATE_LIMIT: { limit: async () => ({ success: true }) },
  CLAN_REVIEW_WEBHOOK_URL: "https://webhook.test",
} as unknown as Env;

const app = newRouter()
  .onError(errorHandler)
  .route("/profiles", profilesRouter)
  .route("/customize", customizeRouter);

const ME = "a".repeat(28);
const OTHER = "b".repeat(28);

async function send(
  method: string,
  path: string,
  body?: object | FormData,
  on = env,
) {
  const background: Promise<unknown>[] = [];
  const isForm = body instanceof FormData;
  const response = await app.request(
    path,
    {
      method,
      ...(body && {
        body: isForm ? body : JSON.stringify(body),
        ...(!isForm && { headers: { "content-type": "application/json" } }),
      }),
    },
    on,
    {
      waitUntil: (work: Promise<unknown>) => background.push(work),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
  );
  await Promise.all(background);
  const { code } = (await response.json()) as { code?: string };
  return code ?? response.status;
}

const sync = (data: object = {}, id = ME, on = env) =>
  send(
    "POST",
    "/profiles",
    {
      id,
      username: "Me",
      accountType: 0,
      clan: { name: "The Pax", rank: 1, icon: 1, title: "" },
      groupName: "Group",
      items: {},
      quests: {},
      skills: { Attack: 1_000_000 },
      ...data,
    },
    on,
  );

const getAccount = async (id = ME) =>
  (await db.select().from(accounts).where(eq(accounts.id, id)))[0];
const getRefused = async () => (await db.select().from(refusedProfiles))[0];
const isBanned = async (id = ME) =>
  (await db.select().from(bans).where(eq(bans.accountId, id))).length > 0;
const ban = (deletesProfile = false, accountId = ME) =>
  banAccount(env, db, { accountId, reason: "abuse", deletesProfile });
const unban = () => db.delete(bans).where(eq(bans.accountId, ME));

const setTo99 = (count: number) =>
  Object.fromEntries(SKILLS.slice(0, count).map((name) => [name, 13_034_431]));
const quest = (name: string) => QUESTS.find((q) => q.name === name)!.id;
const DESERT_TREASURE = quest("Desert Treasure I");
const IKOV = quest("Temple of Ikov");

describe("a banned account", () => {
  test("is refused everywhere the plugin sends or logs in", async () => {
    await sync();
    await ban();
    const model = new FormData();
    model.set("accountId", ME);
    model.set("model", new File(["x"], "model.glb"));

    expect(await sync()).toBe("Banned");
    expect(await send("GET", `/profiles/accounts/${ME}`)).toBe("Banned");
    expect(await send("POST", "/profiles/models", model)).toBe("Banned");
    for (const [path, body] of [
      ["/profiles/boss-records", { killCounts: { zulrah: 500 } }],
      ["/profiles/set-default-clog-page", { page: "Zulrah" }],
      ["/profiles/activities", { activities: [] }],
      ["/customize/link", {}],
    ] as const) {
      expect(await send("POST", path, { id: ME, ...body })).toBe("Banned");
    }
  });

  test("disappears, and is back after the first sync once unbanned", async () => {
    await sync({ skills: { Attack: 0 } });
    await sync({ skills: { Attack: 13_100_000 } });
    files.set("me", "model");
    await db.insert(profileTokens).values({
      accountId: ME,
      tokenHash: "x",
      kind: "session",
      expiresAt: sql`now() + interval '1 day'`,
    });
    const before = await getAccount();
    const feed = async () =>
      (await getClanActivities(db, "The Pax")).activities.length;
    const shown = await feed();
    expect(shown).toBeGreaterThan(0);

    await ban();
    const hidden = await getAccount();
    expect(hidden).toMatchObject({
      clanName: null,
      groupName: null,
      updatedAt: before!.updatedAt,
    });
    expect(isPlaceholderUsername(hidden!.username)).toBe(true);
    expect(await feed()).toBe(0);
    expect(await db.select().from(profileTokens)).toEqual([]);
    expect((await db.select().from(bans))[0]!.username).toBe("Me");

    await unban();
    expect(await sync({ skills: { Attack: 13_100_000 } })).toBe(200);
    expect(await getAccount()).toMatchObject({
      username: "Me",
      clanName: "The Pax",
      groupName: "Group",
    });
    expect(await feed()).toBe(shown);
  });

  test("stays banned when its profile is deleted", async () => {
    await sync();
    await ban();
    expect(await send("DELETE", `/profiles/${ME}`)).toBe(200);
    expect(await sync()).toBe("Banned");

    await sync({ username: "Other" }, OTHER);
    await ban(true, OTHER);
    expect(await getAccount(OTHER)).toBeUndefined();
    expect(await sync({}, OTHER)).toBe("Banned");
  });

  test("frees its name for whoever waits for it", async () => {
    await sync();
    await sync({}, OTHER);
    expect((await getAccount(OTHER))!.pendingUsername).toBe("Me");
    await ban();
    expect(await getAccount(OTHER)).toMatchObject({
      username: "Me",
      pendingUsername: null,
    });
  });

  test("can be banned again without losing its real name", async () => {
    await sync();
    // Last synced before we kept the reported name.
    await db.update(accounts).set({ reportedName: null });
    await ban();
    await ban();
    expect((await db.select().from(bans))[0]!.username).toBe("Me");
  });

  test("is known by its real name, also when it was waiting for it", async () => {
    await sync();
    await sync({}, OTHER);
    await ban(false, OTHER);
    expect((await db.select().from(bans))[0]!.username).toBe("Me");
    expect(await getAccount()).toMatchObject({ username: "Me" });
  });

  test("can't be found by the name it has while hidden", async () => {
    await sync();
    expect(await searchProfiles(db, "me")).toHaveLength(1);
    await ban();
    expect(await searchProfiles(db, "me")).toEqual([]);
    expect(await searchProfiles(db, "archive")).toEqual([]);
  });

  test("keeps its model for when it is back, even right after", async () => {
    const kv = new Map<string, string>();
    const kvEnv = {
      ...env,
      KV: {
        ...env.KV,
        get: async (key: string) =>
          kv.has(key) ? JSON.parse(kv.get(key)!) : null,
        put: async (key: string, value: string) => void kv.set(key, value),
      },
    } as unknown as Env;
    await sync({}, ME, kvEnv);
    files.set("me", "model");
    // KV can serve the old copy for a minute after we delete it.
    await ban();
    expect(files.has("me")).toBe(false);
    await unban();
    await sync({}, ME, kvEnv);
    expect((await getAccount())!.username).toBe("Me");
    expect(files.get("me")).toBe("model");
  });

  test("is not half banned when moving its model fails", async () => {
    await sync();
    files.set("me", "model").set("me-pet", "pet");
    const put = vi.spyOn(env.BUCKET, "put").mockRejectedValueOnce("down");
    await expect(ban(true)).rejects.toBe("down");
    expect(await isBanned()).toBe(false);
    expect(await getAccount()).toMatchObject({ username: "Me" });
    expect([...files.keys()].sort()).toEqual(["me", "me-pet"]);

    await ban(true);
    expect(await getAccount()).toBeUndefined();
    expect([...files.keys()]).toEqual([]);
    put.mockRestore();
  });

  test("gets no profile from a first sync that was already running", async () => {
    const banned = vi.spyOn(profileUpdates, "getProfileUpdates");
    banned.mockImplementationOnce(async (...args) => {
      const updates = await getProfileUpdates(...args);
      await db
        .insert(bans)
        .values({ accountId: ME, username: "Me", reason: "other" });
      return updates;
    });
    expect(await sync()).toBe("Banned");
    expect(await getAccount()).toBeUndefined();
    banned.mockRestore();
  });

  test("is only one account", async () => {
    await sync();
    await sync({ username: "Other" }, OTHER);
    await ban();
    expect(await sync({ username: "Other" }, OTHER)).toBe(200);
    await expect(assertNotBanned(db, OTHER)).resolves.toBeUndefined();
  });
});

describe("signs of a fake profile", () => {
  const sign = (
    skills: Record<string, number>,
    quests: Record<number, number> = {},
  ) => getFakeSign({ skills, quests });

  test("are only what the real game can't produce", () => {
    expect(sign(setTo99(10))).toBe("skills_set_to_99");
    expect(sign(setTo99(9))).toBeNull();
    const maxed = Object.fromEntries(SKILLS.map((name) => [name, 13_034_432]));
    expect(sign(maxed)).toBeNull();

    const { FINISHED, IN_PROGRESS } = QuestState;
    expect(sign({}, { [DESERT_TREASURE]: FINISHED, [IKOV]: IN_PROGRESS })).toBe(
      "impossible_quests",
    );
    expect(sign({}, { [DESERT_TREASURE]: FINISHED, [IKOV]: FINISHED })).toBe(
      null,
    );
    expect(sign({}, { [DESERT_TREASURE]: IN_PROGRESS, [IKOV]: 0 })).toBeNull();
    // A quest the plugin didn't send says nothing.
    expect(sign({}, { [DESERT_TREASURE]: FINISHED })).toBeNull();
  });
});

describe("a new profile that looks fake", () => {
  const fake = { skills: setTo99(18) };
  const daysPassed = (days: number) =>
    db.update(refusedProfiles).set({
      firstRefusedAt: sql`${refusedProfiles.firstRefusedAt} - make_interval(days => ${days}::int)`,
      lastRefusedAt: sql`${refusedProfiles.lastRefusedAt} - make_interval(days => ${days}::int)`,
    });

  test("is refused and reported once, without a ban", async () => {
    expect(await sync(fake)).toBe("NotRealGame");
    expect(await sync(fake)).toBe("NotRealGame");
    expect(await getAccount()).toBeUndefined();
    expect(await isBanned()).toBe(false);
    expect(await getRefused()).toMatchObject({ days: 1, isOnHiscores: false });
    expect(news).toEqual(["New profile refused, it looks fake"]);
  });

  test("is reported with what tells if it could be a real player", async () => {
    await sync({}, OTHER);
    hiscores = { Overall: 5_000, Attack: 5_000 };
    await sync({ ...fake, username: "me", items: { 4151: 1 } });
    expect(lastNews.description).toContain("https://runeprofile.com/me");
    expect(lastNews.description).toContain("Never banned by itself");
    const fields = lastNews.fields.map(({ name, value }) => [name, value]);
    expect(Object.fromEntries(fields)).toMatchObject({
      Name: "me",
      "Set to exactly 99": "18 of 24 skills",
      "Total XP": "234,619,758 \\(hiscores 5,000\\)",
      "Collection log": "1 item",
      Clan: "The Pax",
      "Profile with this name":
        "Yes, on another account that synced less than an hour ago",
    });
    expect(JSON.stringify(lastNews)).not.toContain(ME);
  });

  test("gets its profile as soon as it syncs normal data", async () => {
    await sync(fake);
    await daysPassed(30);
    expect(await sync()).toBe(200);
    expect(await getAccount()).toMatchObject({ username: "Me" });
    expect(await getRefused()).toBeUndefined();
  });

  test("is saved when the hiscores have the same XP", async () => {
    hiscores = fake.skills;
    expect(await sync(fake)).toBe(200);
    expect(news).toEqual([]);
  });

  test("is not held against anyone while the hiscores are down", async () => {
    hiscores = "down";
    expect(await sync(fake)).toBe("Unverified");
    expect(await getAccount()).toBeUndefined();
    expect(await getRefused()).toBeUndefined();
  });

  test("is banned after 3 days of trying, a week after the first", async () => {
    await sync(fake);
    await daysPassed(3);
    await sync(fake);
    await daysPassed(3);
    expect(await sync(fake)).toBe("NotRealGame");
    // Three days, but not a week yet.
    expect(await isBanned()).toBe(false);
    await daysPassed(1);
    expect(await sync(fake)).toBe("NotRealGame");
    expect(await isBanned()).toBe(true);
    expect((await db.select().from(bans))[0]).toMatchObject({
      username: "Me",
      reason: "private_server",
      isAutomatic: true,
    });
    expect(await getRefused()).toBeUndefined();
    expect(news.at(-1)).toBe("Account banned, it kept looking fake");
    expect(lastNews.description).toContain("Refused on 4 different days");
    expect(await sync()).toBe("Banned");
  });

  test("is not banned for two days, however far apart", async () => {
    await sync(fake);
    await daysPassed(60);
    await sync(fake);
    expect(await isBanned()).toBe(false);
  });

  test("is never banned if the hiscores knew the name once", async () => {
    hiscores = { Attack: 5_000 };
    await sync(fake);
    hiscores = null;
    for (let i = 0; i < 5; i++) {
      await daysPassed(5);
      expect(await sync(fake)).toBe("NotRealGame");
    }
    expect(await isBanned()).toBe(false);
  });

  test("is saved once an admin allows it", async () => {
    await sync(fake);
    await db.update(refusedProfiles).set({ isAllowed: true });
    // Something else going wrong doesn't use it up.
    const failing = vi
      .spyOn(db, "transaction")
      .mockRejectedValueOnce(new Error("down"));
    expect(await sync(fake)).toBe("UnexpectedError");
    failing.mockRestore();
    expect(await getRefused()).toMatchObject({ isAllowed: true });
    expect(await sync(fake)).toBe(200);
    expect(await getRefused()).toBeUndefined();
    expect(await sync(fake)).toBe(200);
  });
});

test("a profile that exists is never refused for looking fake", async () => {
  await sync();
  expect(
    await sync({
      skills: setTo99(20),
      quests: { [DESERT_TREASURE]: QuestState.FINISHED, [IKOV]: 0 },
    }),
  ).toBe(200);
  expect(await getRefused()).toBeUndefined();
  expect(await db.select().from(activities)).not.toEqual([]);
});
