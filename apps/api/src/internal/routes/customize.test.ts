import { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createHmac } from "node:crypto";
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
import { Database, accounts, profileTokens, supporters } from "@runeprofile/db";

import { customizeRouter } from "~/internal/routes/customize";
import { patreonRouter } from "~/internal/routes/patreon";
import { getAllClanMembers } from "~/lib/clan/get-clan-members";
import { errorHandler, newRouter } from "~/lib/helpers";
import { getProfileByUsername } from "~/lib/profiles/get-profile";
import { searchProfiles } from "~/lib/profiles/search-profiles";
import { syncPatreon } from "~/lib/supporters/patreon";
import { deleteExpiredTokens } from "~/lib/supporters/tokens";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<typeof import("@runeprofile/db")>()),
  drizzle: () => db,
}));

const ALICE = "a".repeat(28);
const BOB = "b".repeat(28);
const CAROL = "c".repeat(28);
const DAN = "d".repeat(28);

let isLimited = false;
const kv = new Map<string, string>();
const env = {
  CUSTOMIZE_RATE_LIMIT: { limit: async () => ({ success: !isLimited }) },
  KV: {
    get: async (key: string) => kv.get(key) ?? null,
    put: async (key: string, value: string) => void kv.set(key, value),
  },
  PATREON_CLIENT_ID: "client",
  PATREON_CLIENT_SECRET: "client-secret",
  PATREON_WEBHOOK_SECRET: "webhook-secret",
  PATREON_CAMPAIGN_ID: "77",
  PATREON_SUPPORTER_TIER_ID: "3",
  PATREON_CLAN_TIER_ID: "6",
  PATREON_CREATOR_REFRESH_TOKEN: "first-refresh",
} as unknown as Env;

const app = newRouter()
  .onError(errorHandler)
  .route("/customize", customizeRouter)
  .route("/patreon", patreonRouter);

/** A browser: keeps the cookies it's given. */
class Browser {
  cookies = new Map<string, string>();

  async send(method: string, path: string, body?: unknown) {
    const response = await app.request(
      path,
      {
        method,
        headers: {
          cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "),
          ...(body !== undefined && { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env,
      { waitUntil: () => {}, passThroughOnException: () => {} } as never,
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value && !/max-age=0/i.test(cookie)) this.cookies.set(name!, value);
      else this.cookies.delete(name!);
    }
    return {
      status: response.status,
      headers: response.headers,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      body: (await response.json()) as any,
    };
  }
  get = (path: string) => this.send("GET", path);
  post = (path: string, body?: unknown) => this.send("POST", path, body);
}

const getLink = async (id: string) => {
  const { body } = await new Browser().post("/customize/link", { id });
  return new URL(body.url).hash.slice(1);
};
async function logIn(id: string, browser = new Browser()) {
  const token = await getLink(id);
  const result = await browser.post("/customize/session", { token });
  expect(result.status).toBe(200);
  return browser;
}

/** Answers like Patreon does. */
function mockPatreon(answers: {
  identity?: unknown;
  pages?: unknown[];
  tiers?: string[];
  deadTokens?: string[];
}) {
  const requests: { url: string; body: string }[] = [];
  const pages = [...(answers.pages ?? [])];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests.push({ url, body: String(init?.body ?? "") });
    if (url.endsWith("/token")) {
      const token = new URLSearchParams(String(init?.body)).get(
        "refresh_token",
      );
      return token && answers.deadTokens?.includes(token)
        ? new Response("", { status: 401 })
        : Response.json({
            access_token: "access",
            refresh_token: "next-refresh",
          });
    }
    if (url.includes("include=tiers")) {
      const data = (answers.tiers ?? ["3", "6"]).map((id) => ({ id }));
      return Response.json({ data: { relationships: { tiers: { data } } } });
    }
    const answer = url.includes("/identity") ? answers.identity : pages.shift();
    return answer ? Response.json(answer) : new Response("", { status: 500 });
  });
  return requests;
}
const member = (userId: string, tiers: string[]) => ({
  type: "member",
  relationships: {
    currently_entitled_tiers: { data: tiers.map((id) => ({ id })) },
    user: { data: { id: userId } },
  },
});
const identity = (userId: string, tiers: string[]) => ({
  data: { id: userId },
  included: [member(userId, tiers), { type: "tier", id: "3" }],
});

async function connect(browser: Browser, userId: string, tiers: string[]) {
  mockPatreon({ identity: identity(userId, tiers) });
  const { username } = (await browser.get("/customize/session")).body;
  const { body } = await browser.post("/customize/patreon/start", { username });
  const state = new URL(body.url).searchParams.get("state");
  return browser.post("/customize/patreon/finish", { code: "code", state });
}

function sendWebhook(event: string, data: unknown, secret = "webhook-secret") {
  const body = JSON.stringify({ data });
  return app.request(
    "/patreon/webhook",
    {
      method: "POST",
      body,
      headers: {
        "x-patreon-event": event,
        "x-patreon-signature": createHmac("md5", secret)
          .update(body)
          .digest("hex"),
      },
    },
    env,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
}

const tierOf = async (id: string) =>
  (await db.query.supporters.findFirst({ where: eq(supporters.accountId, id) }))
    ?.patreonTier;

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
});
beforeEach(async () => {
  isLimited = false;
  kv.clear();
  const clan = {
    accountType: 0,
    clanName: "The Pax",
    clanRank: 1,
    clanIcon: 1,
    clanTitle: "Member",
  };
  await db.insert(accounts).values([
    { id: ALICE, username: "Alice", ...clan },
    { id: BOB, username: "Bob", ...clan },
    { id: CAROL, username: "Carol", accountType: 0 },
    { id: DAN, username: "Dan", accountType: 0 },
  ]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete(accounts);
});

describe("logging in", () => {
  test("a link works once", async () => {
    const token = await getLink(ALICE);
    const browser = new Browser();
    const first = await browser.post("/customize/session", { token });
    expect(first.body).toEqual({
      username: "Alice",
      badge: null,
      cosmetics: {},
      patreon: null,
    });
    expect((await browser.get("/customize/session")).body.username).toBe(
      "Alice",
    );

    const second = await new Browser().post("/customize/session", { token });
    expect([second.status, second.body.code]).toEqual([
      401,
      "LoginLinkExpired",
    ]);
  });

  test("two uses at the same moment give one session", async () => {
    const token = await getLink(ALICE);
    const results = await Promise.all(
      [1, 2].map(() => new Browser().post("/customize/session", { token })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  test("a new link replaces the previous one", async () => {
    const old = await getLink(ALICE);
    await getLink(ALICE);
    const result = await new Browser().post("/customize/session", {
      token: old,
    });
    expect(result.status).toBe(401);
  });

  test("links and sessions run out", async () => {
    const browser = await logIn(ALICE);
    const token = await getLink(ALICE);
    await db
      .update(profileTokens)
      .set({ expiresAt: sql`now() - interval '1 second'` });
    expect((await browser.get("/customize/session")).status).toBe(401);
    expect(
      (await new Browser().post("/customize/session", { token })).status,
    ).toBe(401);

    await deleteExpiredTokens(db);
    expect(await db.query.profileTokens.findMany()).toEqual([]);
  });

  test("a link can't be used as a session, or the other way around", async () => {
    const browser = new Browser();
    browser.cookies.set("__Host-session", await getLink(ALICE));
    expect((await browser.get("/customize/session")).status).toBe(401);

    const session = (await logIn(ALICE)).cookies.get("__Host-session");
    const result = await new Browser().post("/customize/session", {
      token: session,
    });
    expect(result.status).toBe(401);
  });

  test("the session cookie is locked down, and only hashes are stored", async () => {
    const token = await getLink(ALICE);
    const result = await new Browser().post("/customize/session", { token });
    const cookie = result.headers.getSetCookie()[0]!;
    for (const part of ["__Host-", "HttpOnly", "Secure", "SameSite=Strict"])
      expect(cookie).toContain(part);
    expect(result.headers.get("cache-control")).toBe("no-store");

    const session = /=([^;]+)/.exec(cookie)![1]!;
    const stored = JSON.stringify(await db.query.profileTokens.findMany());
    expect(stored).not.toContain(session);
    expect(stored).not.toContain(token);
  });

  test("logging out ends the session everywhere", async () => {
    const browser = await logIn(ALICE);
    const copy = new Browser();
    copy.cookies = new Map(browser.cookies);
    await browser.post("/customize/logout");
    expect(browser.cookies.size).toBe(0);
    expect((await copy.get("/customize/session")).status).toBe(401);
  });

  test("never answers with the account id", async () => {
    const browser = await logIn(ALICE);
    const answers = [
      await new Browser().post("/customize/link", { id: ALICE }),
      await browser.get("/customize/session"),
      await connect(browser, "u1", ["3"]),
    ];
    expect(JSON.stringify(answers.map((a) => a.body))).not.toContain(ALICE);
  });

  test("unknown accounts and rate limits are refused", async () => {
    const id = "z".repeat(28);
    const browser = new Browser();
    expect((await browser.post("/customize/link", { id })).status).toBe(404);
    isLimited = true;
    expect((await browser.post("/customize/link", { id: ALICE })).status).toBe(
      429,
    );
  });
});

describe("saving a look", () => {
  const look = { nameEffect: "ember", panelTheme: "blossom" };

  test("needs a session and active support", async () => {
    expect(
      (await new Browser().post("/customize/look", { username: "Alice", look }))
        .status,
    ).toBe(401);
    const browser = await logIn(ALICE);
    expect(
      (await browser.post("/customize/look", { username: "Alice", look }))
        .status,
    ).toBe(403);
    await connect(browser, "u1", []);
    expect(
      (await browser.post("/customize/look", { username: "Alice", look }))
        .status,
    ).toBe(403);
  });

  test("only takes choices we offer", async () => {
    const browser = await logIn(ALICE);
    await connect(browser, "u1", ["3"]);
    const result = await browser.post("/customize/look", {
      username: "Alice",
      look: { nameEffect: "url(evil)" },
    });
    expect(result.status).toBe(400);
  });

  test("shows on the profile and in lists, until support ends", async () => {
    const browser = await logIn(ALICE);
    await connect(browser, "u1", ["3"]);
    expect(
      (await browser.post("/customize/look", { username: "Alice", look }))
        .status,
    ).toBe(200);

    const inList = { badge: "supporter", nameEffect: "ember" };
    expect((await getProfileByUsername(db, "alice")).perks).toEqual({
      badge: "supporter",
      ...look,
    });
    expect((await searchProfiles(db, "ali"))[0]!.perks).toEqual(inList);
    const members = await getAllClanMembers(db, "the pax");
    expect(members.map((m) => m.perks)).toEqual([inList, null]);

    await sendWebhook("members:update", member("u1", []));
    expect((await getProfileByUsername(db, "alice")).perks).toBeNull();
    // Kept for when they come back.
    expect((await browser.get("/customize/session")).body.cosmetics).toEqual(
      look,
    );
  });

  test("early supporters don't need Patreon", async () => {
    await db
      .insert(supporters)
      .values({ accountId: ALICE, isEarlySupporter: true });
    const browser = await logIn(ALICE);
    expect(
      (await browser.post("/customize/look", { username: "Alice", look }))
        .status,
    ).toBe(200);
    expect((await getProfileByUsername(db, "alice")).perks?.badge).toBe(
      "early-supporter",
    );
  });
});

describe("connecting Patreon", () => {
  test("gives the tier that is paid for", async () => {
    const browser = await logIn(ALICE);
    const connected = async (tiers: string[]) =>
      (await connect(browser, "u1", tiers)).body.customization.patreon;
    expect(await connected(["3"])).toEqual({
      tier: "supporter",
      otherProfiles: [],
    });
    expect((await connected(["3", "6"])).tier).toBe("clan");
    // A free member, or another creator's tier.
    expect((await connected(["999"])).tier).toBe(null);
  });

  describe("to more than one profile", () => {
    /** Alice and Bob are on it, and Carol has to choose. */
    async function fill() {
      await connect(await logIn(ALICE), "u1", ["3"]);
      await connect(await logIn(BOB), "u1", ["3"]);
      const carol = await logIn(CAROL);
      const result = await connect(carol, "u1", ["3"]);
      return { carol, result };
    }
    const replace = (browser: Browser, replaced: string, username = "Carol") =>
      browser.post("/customize/patreon/replace", {
        username,
        replace: replaced,
      });

    test("covers two, each with their own look", async () => {
      const alice = await logIn(ALICE);
      await connect(alice, "u1", ["3"]);
      const bob = await logIn(BOB);
      const { body } = await connect(bob, "u1", ["6"]);
      expect(body.customization.patreon).toEqual({
        tier: "clan",
        otherProfiles: ["Alice"],
      });
      // What Patreon just said goes for both.
      expect(await tierOf(ALICE)).toBe("clan");

      const look = { nameEffect: "ember" };
      await alice.post("/customize/look", { username: "Alice", look });
      expect((await getProfileByUsername(db, "alice")).perks?.nameEffect).toBe(
        "ember",
      );
      expect((await getProfileByUsername(db, "bob")).perks).toEqual({
        badge: "supporter",
      });

      await sendWebhook("members:delete", member("u1", []));
      expect([await tierOf(ALICE), await tierOf(BOB)]).toEqual([null, null]);
      mockPatreon({ pages: [{ data: [member("u1", ["3"])] }] });
      await syncPatreon(db, env.KV, env as never);
      expect([await tierOf(ALICE), await tierOf(BOB)]).toEqual([
        "supporter",
        "supporter",
      ]);
    });

    test("asks which one a third replaces, and changes nothing yet", async () => {
      const { carol, result } = await fill();
      expect(result.body.replaceOneOf).toEqual(["Alice", "Bob"]);
      expect(result.body.customization.patreon).toBeNull();
      expect(await tierOf(ALICE)).toBe("supporter");

      // Cancelled at Patreon while choosing.
      await sendWebhook("members:update", member("u1", []));
      const { body } = await replace(carol, "Alice");
      expect(body.replaceOneOf).toBeNull();
      expect(body.customization.patreon).toEqual({
        tier: null,
        otherProfiles: ["Bob"],
      });
      const alice = await db.query.supporters.findFirst({
        where: eq(supporters.accountId, ALICE),
      });
      expect([alice?.patreonUserId, alice?.patreonTier]).toEqual([null, null]);
      expect(JSON.stringify([result.body, body])).not.toContain(CAROL);
      // The choice is spent.
      expect((await replace(carol, "Bob")).body.code).toBe(
        "PatreonStateMismatch",
      );
    });

    test("only replaces a profile that is on that Patreon", async () => {
      const { carol } = await fill();
      await connect(await logIn(DAN), "u2", ["3"]);
      const { body } = await replace(carol, "Dan");
      expect(body.replaceOneOf).toEqual(["Alice", "Bob"]);
      expect(await tierOf(DAN)).toBe("supporter");
      expect(await tierOf(CAROL)).toBeUndefined();
    });

    test("needs the choice this login was given, unchanged and in time", async () => {
      const { carol } = await fill();
      const cookie = "__Host-patreon-choice";
      const choice = carol.cookies.get(cookie)!;
      const refused = async (browser: Browser, username?: string) => {
        const { body } = await replace(browser, "Alice", username);
        expect(body.code).toBe("PatreonStateMismatch");
        expect(await tierOf(ALICE)).toBe("supporter");
      };

      const dan = await logIn(DAN);
      await refused(dan, "Dan");
      dan.cookies.set(cookie, choice);
      await refused(dan, "Dan");

      carol.cookies.set(cookie, choice.replace("u1", "u2"));
      await refused(carol);

      carol.cookies.set(cookie, choice);
      const later = Date.now() + 16 * 60 * 1000;
      vi.spyOn(Date, "now").mockReturnValue(later);
      await refused(carol);
      vi.mocked(Date.now).mockRestore();
      expect((await replace(carol, "Alice")).status).toBe(200);
    });

    test("starts over when the others were disconnected while choosing", async () => {
      const { carol } = await fill();
      await db
        .update(supporters)
        .set({ patreonUserId: null, patreonTier: null });
      const { body } = await replace(carol, "Alice");
      expect(body.code).toBe("PatreonStateMismatch");
      expect(await tierOf(CAROL)).toBeUndefined();
    });

    test("connecting a profile again doesn't count twice", async () => {
      const alice = await logIn(ALICE);
      await connect(alice, "u1", ["3"]);
      await connect(await logIn(BOB), "u1", ["3"]);
      const { body } = await connect(alice, "u1", ["3"]);
      expect(body.replaceOneOf).toBeNull();
    });

    test("disconnecting one leaves the other, and makes room", async () => {
      const { carol } = await fill();
      const bob = await logIn(BOB);
      await bob.post("/customize/patreon/disconnect", { username: "Bob" });
      expect(await tierOf(ALICE)).toBe("supporter");
      const { body } = await connect(carol, "u1", ["3"]);
      expect(body.customization.patreon.otherProfiles).toEqual(["Alice"]);
    });
  });

  test("refuses an answer this browser didn't ask for", async () => {
    mockPatreon({ identity: identity("u1", ["3"]) });
    const attacker = await logIn(BOB);
    const { body } = await attacker.post("/customize/patreon/start", {
      username: "Bob",
    });
    const state = new URL(body.url).searchParams.get("state");

    const victim = await logIn(ALICE);
    const finish = () =>
      victim.post("/customize/patreon/finish", { code: "code", state });
    expect((await finish()).body.code).toBe("PatreonStateMismatch");
    await victim.post("/customize/patreon/start", { username: "Alice" });
    expect((await finish()).body.code).toBe("PatreonStateMismatch");
    expect(await tierOf(ALICE)).toBeUndefined();
  });

  test("refuses it after switching to another profile halfway", async () => {
    mockPatreon({ identity: identity("u1", ["3"]) });
    const browser = await logIn(ALICE);
    const { body } = await browser.post("/customize/patreon/start", {
      username: "Alice",
    });
    const state = new URL(body.url).searchParams.get("state");
    await logIn(BOB, browser);
    const result = await browser.post("/customize/patreon/finish", {
      code: "code",
      state,
    });
    expect(result.body.code).toBe("PatreonStateMismatch");
  });

  test("changes nothing when Patreon is down", async () => {
    const browser = await logIn(ALICE);
    mockPatreon({});
    const { body } = await browser.post("/customize/patreon/start", {
      username: "Alice",
    });
    const state = new URL(body.url).searchParams.get("state");
    const result = await browser.post("/customize/patreon/finish", {
      code: "code",
      state,
    });
    expect([result.status, result.body.code]).toEqual([500, "PatreonError"]);
    expect(await tierOf(ALICE)).toBeUndefined();
  });

  test("a tab that still shows another profile can't change this one", async () => {
    const browser = await logIn(ALICE);
    await logIn(BOB, browser);
    await connect(browser, "u1", ["3"]);
    const username = "Alice";
    const results = [
      await browser.post("/customize/patreon/start", { username }),
      await browser.post("/customize/patreon/disconnect", { username }),
      await browser.post("/customize/look", { username, look: {} }),
    ];
    expect(results.map((r) => [r.status, r.body.code])).toEqual(
      Array(3).fill([409, "OtherProfile"]),
    );
    expect(await tierOf(BOB)).toBe("supporter");
  });

  test("disconnecting ends Patreon support but not early support", async () => {
    await db
      .insert(supporters)
      .values({ accountId: ALICE, isEarlySupporter: true });
    const browser = await logIn(ALICE);
    await connect(browser, "u1", ["3"]);
    const { body } = await browser.post("/customize/patreon/disconnect", {
      username: "Alice",
    });
    expect([body.patreon, body.badge]).toEqual([null, "early-supporter"]);
  });
});

describe("staying up to date", () => {
  beforeEach(async () => {
    await db.insert(supporters).values([
      { accountId: ALICE, patreonUserId: "u1", patreonTier: "supporter" },
      { accountId: BOB, patreonUserId: "u2", patreonTier: null },
    ]);
  });

  test("webhooks need our signature", async () => {
    const gone = member("u1", []);
    expect((await sendWebhook("members:update", gone, "wrong")).status).toBe(
      401,
    );
    const unsigned = await app.request(
      "/patreon/webhook",
      { method: "POST", body: "{}" },
      env,
    );
    expect(unsigned.status).toBe(401);
    expect(await tierOf(ALICE)).toBe("supporter");
  });

  test("webhooks start, change and end support", async () => {
    await sendWebhook("members:pledge:create", member("u2", ["6"]));
    expect(await tierOf(BOB)).toBe("clan");
    // Cancelled, but paid until the end of the month.
    await sendWebhook("members:pledge:delete", member("u1", ["3"]));
    expect(await tierOf(ALICE)).toBe("supporter");
    await sendWebhook("members:delete", member("u1", ["3"]));
    expect(await tierOf(ALICE)).toBeNull();
    const stranger = await sendWebhook("members:create", member("u9", ["3"]));
    expect(stranger.status).toBe(200);
  });

  describe("tells us in our Discord", () => {
    const DISCORD = "https://discord.com/api/webhooks/1/x";
    const vars = env as unknown as Record<string, string | undefined>;
    beforeEach(() => {
      vars.CLAN_REVIEW_WEBHOOK_URL = DISCORD;
    });
    afterEach(() => {
      delete vars.CLAN_REVIEW_WEBHOOK_URL;
    });
    const told = (requests: { url: string; body: string }[]) =>
      requests
        .filter(({ url }) => url === DISCORD)
        .map(({ body }) => {
          const { title, fields } = JSON.parse(body).embeds[0];
          return [title, ...fields.map((f: { value: string }) => f.value)];
        });

    test("about a new paying member, once and without their links", async () => {
      const requests = mockPatreon({});
      const joined = {
        ...member("u9", ["6"]),
        attributes: { full_name: "[Free](https://evil.com)", email: "a@b.c" },
      };
      await sendWebhook("members:create", joined);
      await sendWebhook("members:pledge:create", joined);
      await sendWebhook("members:update", joined);
      expect(told(requests)).toEqual([
        [
          "New Patreon member",
          "\\[Free\\]\\(https\\://evil.com\\)",
          "Clan Supporter",
        ],
      ]);
      expect(JSON.stringify(requests)).not.toContain("a@b.c");
    });

    test("about a member without a name or tier", async () => {
      const requests = mockPatreon({});
      for (const attributes of [null, { full_name: "  " }]) {
        const result = await sendWebhook("members:pledge:create", {
          ...member("u9", []),
          attributes,
        });
        expect(result.status).toBe(200);
      }
      expect(told(requests)).toEqual(
        Array(2).fill(["New Patreon member", "Hidden", "Not known yet"]),
      );
    });

    test("about a replaced profile once it is replaced", async () => {
      await db.insert(supporters).values({
        accountId: DAN,
        patreonUserId: "u1",
        patreonTier: "supporter",
      });
      const browser = await logIn(CAROL);
      const requests = mockPatreon({ identity: identity("u1", ["3"]) });
      const start = await browser.post("/customize/patreon/start", {
        username: "Carol",
      });
      const state = new URL(start.body.url).searchParams.get("state");
      await browser.post("/customize/patreon/finish", { code: "c", state });
      expect(told(requests)).toEqual([]);
      await browser.post("/customize/patreon/replace", {
        username: "Carol",
        replace: "Dan",
      });
      expect(told(requests)).toEqual([
        ["Patreon connected to a profile", "Carol", "Supporter"],
      ]);
    });

    test("about nobody who connects without paying", async () => {
      const browser = await logIn(CAROL);
      const requests = mockPatreon({ identity: identity("u5", []) });
      const start = await browser.post("/customize/patreon/start", {
        username: "Carol",
      });
      const state = new URL(start.body.url).searchParams.get("state");
      await browser.post("/customize/patreon/finish", { code: "c", state });
      expect(told(requests)).toEqual([]);
    });

    test("about a connected profile, but not when connecting it again", async () => {
      const browser = await logIn(CAROL);
      for (const expected of [
        [["Patreon connected to a profile", "Carol", "Supporter"]],
        [],
      ]) {
        const requests = mockPatreon({ identity: identity("u5", ["3"]) });
        const start = await browser.post("/customize/patreon/start", {
          username: "Carol",
        });
        const state = new URL(start.body.url).searchParams.get("state");
        await browser.post("/customize/patreon/finish", { code: "c", state });
        expect(told(requests)).toEqual(expected);
      }
    });
  });

  const next = (cursor: string | null) => ({
    pagination: { cursors: { next: cursor } },
  });

  test("the daily check reads every page and fixes what's wrong", async () => {
    const requests = mockPatreon({
      pages: [
        { data: [member("u9", ["3"])], meta: next("page2") },
        { data: [member("u2", ["3"])], meta: next(null) },
      ],
    });
    await syncPatreon(db, env.KV, env as never);
    expect([await tierOf(ALICE), await tierOf(BOB)]).toEqual([
      null,
      "supporter",
    ]);
    expect(requests[0]!.body).toContain("refresh_token=first-refresh");

    const later = mockPatreon({ pages: [{ data: [] }] });
    await syncPatreon(db, env.KV, env as never);
    expect(later[0]!.body).toContain("refresh_token=next-refresh");
  });

  test("the daily check takes nothing away when Patreon fails halfway", async () => {
    mockPatreon({ pages: [{ data: [], meta: next("page2") }] });
    await expect(syncPatreon(db, env.KV, env as never)).rejects.toThrow();
    expect(await tierOf(ALICE)).toBe("supporter");
  });

  const expectStopped = async (answers: Parameters<typeof mockPatreon>[0]) => {
    mockPatreon(answers);
    await expect(syncPatreon(db, env.KV, env as never)).rejects.toThrow();
    expect(await tierOf(ALICE)).toBe("supporter");
  };

  test("the daily check stops when a tier id isn't ours or the list is short", async () => {
    await expectStopped({ tiers: ["3", "7"], pages: [{ data: [] }] });
    const meta = { pagination: { cursors: { next: null }, total: 40 } };
    await expectStopped({ pages: [{ data: [], meta }] });
  });

  test("a tier id that isn't set takes nothing away", async () => {
    const vars = env as unknown as Record<string, string | undefined>;
    vars.PATREON_SUPPORTER_TIER_ID = undefined;
    try {
      const result = await sendWebhook("members:update", member("u1", ["3"]));
      expect(result.status).toBe(500);
      await expectStopped({ pages: [{ data: [member("u1", ["3"])] }] });
    } finally {
      vars.PATREON_SUPPORTER_TIER_ID = "3";
    }
  });

  test("a new secret is enough when the stored token is refused", async () => {
    kv.set("patreon:creator-refresh-token", "dead");
    mockPatreon({
      deadTokens: ["dead"],
      pages: [{ data: [member("u1", ["6"])] }],
    });
    await syncPatreon(db, env.KV, env as never);
    expect(await tierOf(ALICE)).toBe("clan");
    expect(kv.get("patreon:creator-refresh-token")).toBe("next-refresh");
  });

  test("a deleted Patreon account doesn't stop the daily check", async () => {
    const deleted = member("u8", []);
    deleted.relationships.user.data = null as never;
    mockPatreon({ pages: [{ data: [deleted, member("u1", ["6"])] }] });
    await syncPatreon(db, env.KV, env as never);
    expect(await tierOf(ALICE)).toBe("clan");
  });

  test("the daily check leaves someone who connects meanwhile alone", async () => {
    await db.delete(supporters).where(eq(supporters.accountId, ALICE));
    mockPatreon({ pages: [{ data: [] }] });
    const answer = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.includes("/members?")) {
        await db.insert(supporters).values({
          accountId: ALICE,
          patreonUserId: "u1",
          patreonTier: "supporter",
        });
      }
      return answer(url, init);
    });
    await syncPatreon(db, env.KV, env as never);
    expect(await tierOf(ALICE)).toBe("supporter");
  });
});
