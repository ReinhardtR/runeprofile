import { PGlite } from "@electric-sql/pglite";
import { type SQL, eq, sql } from "drizzle-orm";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import {
  type MockInstance,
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
  clanClaims,
  clanLooks,
  clanReports,
  clanStaff,
  clans,
  discordWatches,
  getClaimEvidence,
  lockClan,
  nameChanges,
  supporters,
} from "@runeprofile/db";
import { MAX_CLAN_STAFF } from "@runeprofile/runescape";

import { clansRouter } from "~/internal/routes/clans";
import { customizeRouter } from "~/internal/routes/customize";
import { profilesRouter } from "~/internal/routes/profiles";
import { recordClanReport } from "~/lib/clan/clan-reports";
import { followRename } from "~/lib/clan/clan-staff";
import { errorHandler, newRouter } from "~/lib/helpers";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<typeof import("@runeprofile/db")>()),
  drizzle: () => db,
}));

const id = (name: string) => name.toLowerCase().padEnd(28, "x");
const OWNER = id("Alice");
const BOB = id("Bob");
const MEMBERS = ["Bob", "Cat", "Dan", "Eve", "Fay"];

const env = {
  CUSTOMIZE_RATE_LIMIT: { limit: async () => ({ success: true }) },
  BUCKET: { put: async () => {}, delete: async () => {} },
  CLAN_REVIEW_WEBHOOK_URL: "https://discord.com/api/webhooks/1/secret",
} as unknown as Env;
const app = newRouter()
  .onError(errorHandler)
  .route("/customize", customizeRouter)
  .route("/profiles", profilesRouter)
  .route("/clans", clansRouter);
let discord: MockInstance<typeof fetch>;

const request = async (path: string, init?: RequestInit) => {
  const response = await app.request(path, init, env, {
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as never);
  const text = await response.text();
  // Whatever anyone asks, an id is a password.
  for (const name of ["Alice", "Mallory", ...MEMBERS])
    expect(text).not.toContain(id(name));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body = JSON.parse(text) as any;
  return {
    status: response.status,
    body,
    cookie: response.headers.getSetCookie()[0]?.split(";")[0] ?? "",
  };
};
const post = (path: string, body: unknown, cookie = "") =>
  request(path, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });

/** Everything someone can do on the page, starting from an account id only. */
async function logIn(name: string) {
  const link = await post("/customize/link", { id: id(name), page: "clan" });
  const token = new URL(link.body.url).hash.slice(1);
  const { cookie } = await post("/customize/session", { token });
  const username = name;
  return {
    cookie,
    read: async () =>
      (await request("/customize/clan", { headers: { cookie } })).body,
    claim: () => post("/customize/clan/claim", { username }, cookie),
    setStaff: (member: string, isStaff = true) =>
      post("/customize/clan/staff", { username, member, isStaff }, cookie),
    savePage: (links = {}, files: Record<string, File> = {}) => {
      const body = new FormData();
      body.set("username", username);
      body.set("links", JSON.stringify(links));
      for (const [kind, file] of Object.entries(files)) body.set(kind, file);
      return request("/customize/clan", {
        method: "POST",
        headers: { cookie },
        body,
      });
    },
  };
}

const player = (name: string, clanRank = 10, clanName = "The Pax") => ({
  id: id(name),
  username: name,
  accountType: 0,
  clanName,
  clanRank,
  clanIcon: 1,
  clanTitle: "Member",
  createdAt: sql`now() - interval '60 days'`,
});
const set = (name: string, values: object) =>
  db
    .update(accounts)
    // Otherwise changing something would count as a sync.
    .set({ updatedAt: sql`updated_at`, ...values })
    .where(eq(accounts.id, id(name)));
/** Who their game says owns the clan. */
const says = async (
  name: string,
  ownerName: string,
  { clanName = "The Pax", ...details }: Partial<Report> = {},
) => {
  const report = { accountId: id(name), clanName, ownerName, ...details };
  await db
    .insert(clanReports)
    .values(report)
    .onConflictDoUpdate({
      target: [clanReports.accountId, clanReports.clanName],
      set: report,
    });
};
type Report = Omit<typeof clanReports.$inferInsert, "reportedAt"> & {
  reportedAt: SQL;
};
const saysNothing = (name: string) =>
  db.delete(clanReports).where(eq(clanReports.accountId, id(name)));
const daysAgo = (days: number) => sql.raw(`now() - interval '${days} days'`);
const getClan = (name = "The Pax") =>
  db.query.clans.findFirst({ where: eq(clans.name, name) });
const getOwner = async () => (await getClan())?.ownerId ?? null;

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
});
beforeEach(async () => {
  await db
    .insert(accounts)
    .values([player("Alice", 126), ...MEMBERS.map((name) => player(name))]);
  for (const name of ["Alice", ...MEMBERS]) await says(name, "alice");
  discord = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(null, { status: 204 }));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete(accounts);
  await db.delete(clans);
  await db.delete(discordWatches);
});

describe("claiming a clan", () => {
  test("works right away when members agree", async () => {
    const alice = await logIn("Alice");
    expect((await alice.read()).management).toMatchObject({
      role: null,
      canClaim: true,
      claim: null,
    });
    const { body } = await alice.claim();
    expect(body.management).toMatchObject({
      role: "owner",
      canClaim: false,
      claim: null,
    });
    expect(await getOwner()).toBe(OWNER);
    expect(discord).not.toHaveBeenCalled();
    expect((await alice.claim()).status).toBe(200);
  });

  test("is only for who is the owner in the game", async () => {
    const bob = await logIn("Bob");
    expect((await bob.claim()).body.code).toBe("NotClanOwner");
    const alice = await logIn("Alice");
    await set("Alice", { clanRank: 125 });
    expect((await alice.claim()).body.code).toBe("NotClanOwner");
    await set("Alice", { clanRank: 126, clanName: null });
    expect((await alice.claim()).body.code).toBe("NotClanOwner");
    await set("Alice", { clanName: "The Pax", banned: true });
    expect((await alice.claim()).body.code).toBe("NotClanOwner");
    expect(await getOwner()).toBeNull();
  });

  test.each<[string, () => Promise<unknown>]>([
    ["too few agree", () => saysNothing("Bob")],
    ["someone disagrees", () => says("Bob", "Zed")],
    [
      "someone new disagrees",
      async () => {
        await db
          .insert(accounts)
          .values({ ...player("Gus"), createdAt: sql`now()` });
        await says("Gus", "Zed");
      },
    ],
    ["one who agrees is too new", () => set("Bob", { createdAt: daysAgo(29) })],
    [
      "one who agrees didn't sync lately",
      () => set("Bob", { updatedAt: daysAgo(31) }),
    ],
    [
      "one who agrees said so long ago",
      () => says("Bob", "Alice", { reportedAt: daysAgo(31) }),
    ],
    [
      "one who agrees said it about another clan",
      async () => {
        await saysNothing("Bob");
        await says("Bob", "Alice", { clanName: "Other" });
      },
    ],
    ["one who agrees is banned", () => set("Bob", { banned: true })],
    ["another says to be the owner", () => set("Bob", { clanRank: 126 })],
    [
      "the owner's profile is new",
      () => set("Alice", { createdAt: daysAgo(3) }),
    ],
    [
      "the owner just took this name",
      () =>
        db
          .insert(nameChanges)
          .values({ accountId: OWNER, oldName: "Zed", newName: "Alice" }),
    ],
  ])("waits for an admin when %s", async (_, change) => {
    await change();
    const alice = await logIn("Alice");
    const { body } = await alice.claim();
    expect(body.management).toMatchObject({
      role: null,
      claim: "pending",
      canClaim: false,
    });
    expect(await getOwner()).toBeNull();
    expect(discord).toHaveBeenCalledTimes(1);
    // Asking again doesn't tell us again.
    await alice.claim();
    expect(discord).toHaveBeenCalledTimes(1);
    expect((await alice.setStaff("Bob")).body.code).toBe("NotClanOwner");
  });

  test("old news doesn't count against it", async () => {
    await db.insert(accounts).values([
      { ...player("Old", 126), updatedAt: daysAgo(40) },
      { ...player("Older"), updatedAt: daysAgo(40) },
    ]);
    await says("Older", "Old", { reportedAt: daysAgo(40) });
    await (await logIn("Alice")).claim();
    expect(await getOwner()).toBe(OWNER);
  });

  test("stays turned down for that clan", async () => {
    await saysNothing("Bob");
    const alice = await logIn("Alice");
    await alice.claim();
    await db.update(clanClaims).set({ status: "denied" });
    expect((await alice.claim()).body.management).toMatchObject({
      claim: "denied",
      canClaim: false,
    });
    expect(discord).toHaveBeenCalledTimes(1);
    // Not by claiming another clan in between either. Nobody hears about that
    // one, as anyone can make up a clan.
    await set("Alice", { clanName: "Other" });
    expect((await alice.claim()).body.management.claim).toBe("pending");
    await set("Alice", { clanName: "The Pax" });
    // Nor once enough members say so.
    await says("Bob", "Alice");
    expect((await alice.claim()).body.management.claim).toBe("denied");
    expect(await getOwner()).toBeNull();
    expect(discord).toHaveBeenCalledTimes(1);
  });

  test("sees through the ways to write a space", async () => {
    await set("Alice", { username: "Ali_ce" });
    for (const name of MEMBERS) await says(name, "ali\u00a0ce");
    const { isEnough } = await getClaimEvidence(db, OWNER);
    expect(isEnough).toBe(true);
  });

  test("goes to a new owner only once the old one stopped being it", async () => {
    await (await logIn("Alice")).claim();
    await set("Bob", { clanRank: 126 });
    for (const name of ["Alice", "Cat", "Dan", "Eve", "Fay"])
      await says(name, "Bob");
    const bob = await logIn("Bob");
    expect((await bob.claim()).body.management.claim).toBe("pending");
    expect(await getOwner()).toBe(OWNER);

    await set("Alice", { clanRank: 125 });
    expect((await bob.claim()).body.management.role).toBe("owner");
    expect(await getOwner()).toBe(BOB);
  });

  test("gives up the clan they had before", async () => {
    const alice = await logIn("Alice");
    await alice.claim();
    await db.update(accounts).set({ clanName: "New Pax" });
    for (const name of MEMBERS)
      await says(name, "Alice", { clanName: "New Pax" });
    expect((await alice.read()).management.role).toBeNull();
    await alice.claim();
    expect(await getOwner()).toBeNull();
    expect((await getClan("New Pax"))?.ownerId).toBe(OWNER);
  });
});

describe("staff", () => {
  test("are picked by the owner and get the button in the plugin", async () => {
    const alice = await logIn("Alice");
    await alice.claim();
    const bob = await logIn("Bob");
    const hasButton = async () =>
      (await request(`/profiles/accounts/${BOB}`)).body.canCustomizeClan;
    expect(await hasButton()).toBe(false);
    expect((await bob.read()).management).toMatchObject({
      role: null,
      staff: [],
    });

    const { body } = await alice.setStaff("bob");
    expect(body.management.staff).toEqual([
      { username: "Bob", isInClan: true },
    ]);
    expect(await hasButton()).toBe(true);
    expect((await bob.read()).management.role).toBe("staff");
    expect((await bob.read()).clan.canEdit).toBe(true);

    // Works for the session they already have.
    await alice.setStaff("Bob", false);
    expect((await bob.read()).management.role).toBeNull();
    expect(await hasButton()).toBe(false);
  });

  test("can't pick or remove staff", async () => {
    const alice = await logIn("Alice");
    await alice.claim();
    await alice.setStaff("Bob");
    await alice.setStaff("Cat");
    const bob = await logIn("Bob");
    for (const result of [
      await bob.setStaff("Dan"),
      await bob.setStaff("Cat", false),
      await bob.claim(),
    ])
      expect([result.status, result.body.code]).toEqual([403, "NotClanOwner"]);
    expect(await db.$count(clanStaff)).toBe(2);
  });

  test("have to be in the clan, and not be the owner", async () => {
    await db.insert(accounts).values(player("Zed", 10, "Other"));
    const alice = await logIn("Alice");
    await alice.claim();
    for (const name of ["Zed", "Nobody", "Alice"])
      expect((await alice.setStaff(name)).body.code).toBe("NotClanMember");
    await set("Bob", { banned: true });
    expect((await alice.setStaff("Bob")).body.code).toBe("NotClanMember");
  });

  test("can't do anything after leaving, until they are back", async () => {
    const alice = await logIn("Alice");
    await alice.claim();
    await alice.setStaff("Bob");
    const bob = await logIn("Bob");
    await set("Bob", { clanName: "Other" });
    expect((await bob.read()).management).toMatchObject({
      role: null,
      staff: [],
    });
    expect((await alice.read()).management.staff).toEqual([
      { username: "Bob", isInClan: false },
    ]);
    await set("Bob", { clanName: "The Pax" });
    expect((await bob.read()).management.role).toBe("staff");
    await set("Bob", { clanName: null });
    expect((await alice.setStaff("Bob", false)).body.management.staff).toEqual(
      [],
    );
  });

  test("are limited in number", async () => {
    const names = Array.from({ length: MAX_CLAN_STAFF }, (_, i) => `Staff${i}`);
    await db.insert(accounts).values(names.map((name) => player(name)));
    const alice = await logIn("Alice");
    await alice.claim();
    const clanId = (await getClan())!.id;
    await db
      .insert(clanStaff)
      .values(names.map((name) => ({ accountId: id(name), clanId })));
    expect((await alice.setStaff("Bob")).body.code).toBe("ClanStaffFull");
    expect((await alice.setStaff("Staff0")).status).toBe(200);
  });

  test("keep looking after the page the owner pays for", async () => {
    await db.insert(supporters).values({
      accountId: OWNER,
      patreonUserId: "u1",
      patreonTier: "clan",
    });
    const alice = await logIn("Alice");
    await alice.claim();
    await alice.setStaff("Bob");
    const bob = await logIn("Bob");
    const links = { website: "https://pax.com/" };
    const publicLinks = async () =>
      (await request("/clans/The%20Pax")).body.page?.links;

    // Nobody pays for it yet.
    expect((await bob.savePage(links)).body.code).toBe("ClanSupportRequired");
    await alice.savePage();
    expect((await bob.savePage(links)).body.status).toBe("pending");
    await db.update(clanLooks).set({ status: "approved" });

    const { body } = await bob.savePage(links);
    expect(body).toMatchObject({ status: "approved", sharedBy: "Alice" });
    expect(await publicLinks()).toEqual(links);
    expect((await alice.read()).page.links).toEqual(links);
    expect(await db.$count(clanLooks)).toBe(1);

    await alice.setStaff("Bob", false);
    expect((await bob.savePage()).body.code).toBe("NotClanEditor");
    await alice.setStaff("Bob");
    await db.update(clanLooks).set({ status: "blocked" });
    expect((await bob.savePage()).body.code).toBe("ClanPageBlocked");
    await db.update(clanLooks).set({ status: "approved" });
    await db.update(supporters).set({ patreonTier: null });
    expect((await bob.savePage()).body.code).toBe("ClanSupportRequired");
    expect(await publicLinks()).toBeUndefined();
  });
});

describe("the page of a clan", () => {
  const links = { website: "https://pax.com/" };
  const publicLinks = async () =>
    (await request("/clans/The%20Pax")).body.page?.links;
  const givePerks = (name: string) =>
    db
      .insert(supporters)
      .values({ accountId: id(name), hasFreeClanPerks: true });
  /** Bob, who is staff, made the page that shows. */
  async function bobMadeIt() {
    await givePerks("Bob");
    const { id: clanId } = await lockClan(db, "The Pax");
    await db.insert(clanStaff).values({ accountId: BOB, clanId });
    await db
      .insert(clanLooks)
      .values({ clanId, sponsorId: BOB, status: "approved", links });
    return clanId;
  }

  test("can't be changed by saying you own a clan nobody claimed", async () => {
    await bobMadeIt();
    await db
      .insert(accounts)
      .values({ ...player("Mallory", 126), createdAt: sql`now()` });
    const attacker = await logIn("Mallory");
    expect((await attacker.read()).page.links).toEqual({});
    const evil = { website: "https://evil.com/" };
    expect((await attacker.savePage(evil)).body.code).toBe("NotClanEditor");
    await givePerks("Mallory");
    expect((await attacker.savePage(evil)).body.code).toBe("NotClanEditor");
    expect(await publicLinks()).toEqual(links);
  });

  test("is one page, also for an owner with perks of their own", async () => {
    await bobMadeIt();
    await givePerks("Alice");
    const alice = await logIn("Alice");
    await alice.claim();
    expect(await alice.read()).toMatchObject({
      sharedBy: "Bob",
      page: { links },
    });
    const { body } = await alice.savePage({ website: "https://new.com/" });
    expect(body.status).toBe("approved");
    expect(await publicLinks()).toEqual({ website: "https://new.com/" });
    expect(await db.$count(clanLooks)).toBe(1);
  });

  test("isn't saved by someone removed during the upload", async () => {
    const clanId = await bobMadeIt();
    await db.insert(clanStaff).values({ accountId: id("Cat"), clanId });
    const cat = await logIn("Cat");
    const put = vi.spyOn(env.BUCKET, "put").mockImplementation(async () => {
      await db.delete(clanStaff).where(eq(clanStaff.accountId, id("Cat")));
      return null as never;
    });
    const view = new DataView(new ArrayBuffer(40));
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((byte, i) =>
      view.setUint8(i, byte),
    );
    view.setUint32(16, 256);
    view.setUint32(20, 256);
    const logo = new File([view.buffer], "logo.png");
    expect((await cat.savePage({}, { logo })).body.code).toBe("NotClanEditor");
    expect(put).toHaveBeenCalled();
    expect(await publicLinks()).toEqual(links);
  });
});

describe("a blocked clan", () => {
  test("can't be claimed or managed, and shows no page", async () => {
    await db
      .insert(supporters)
      .values({ accountId: OWNER, hasFreeClanPerks: true });
    const alice = await logIn("Alice");
    await alice.claim();
    await alice.setStaff("Bob");
    await alice.savePage();
    await db.update(clanLooks).set({ status: "approved" });
    const page = async () => (await request("/clans/The%20Pax")).body.page;
    expect(await page()).not.toBeNull();

    await db.update(clans).set({ blockedAt: sql`now()` });
    expect(await page()).toBeNull();
    expect((await alice.read()).management).toMatchObject({
      role: null,
      isBlocked: true,
      canClaim: false,
    });
    expect((await alice.claim()).body.code).toBe("ClanBlocked");
    expect((await alice.setStaff("Cat")).body.code).toBe("NotClanOwner");
    expect((await alice.savePage()).body.code).toBe("NotClanEditor");
    const bob = await logIn("Bob");
    expect((await bob.read()).management.role).toBeNull();
  });
});

describe("someone who makes up their own profile", () => {
  const mallory = () => player("Mallory", 126);

  test("gets no say in a clan by calling themselves its owner", async () => {
    await (await logIn("Alice")).claim();
    await db.insert(accounts).values(mallory());
    const attacker = await logIn("Mallory");
    expect((await attacker.claim()).body.management.claim).toBe("pending");
    expect((await attacker.setStaff("Bob")).body.code).toBe("NotClanOwner");
    await db
      .insert(supporters)
      .values({ accountId: id("Mallory"), hasFreeClanPerks: true });
    expect((await attacker.savePage()).body.code).toBe("NotClanEditor");
    // The real owner keeps everything.
    expect((await (await logIn("Alice")).setStaff("Bob")).status).toBe(200);
  });

  test("can't win with fake members while real ones sync", async () => {
    await db.insert(accounts).values(mallory());
    const fakes = Array.from({ length: 10 }, (_, i) => `Fake${i}`);
    await db.insert(accounts).values(fakes.map((name) => player(name)));
    for (const name of fakes) await says(name, "Mallory");
    const attacker = await logIn("Mallory");
    expect((await attacker.claim()).body.management.claim).toBe("pending");
    expect(await getOwner()).toBeNull();
  });

  test("can't use a session for another profile", async () => {
    await (await logIn("Alice")).claim();
    const bob = await logIn("Bob");
    const result = await post(
      "/customize/clan/staff",
      { username: "Alice", member: "Bob", isStaff: true },
      bob.cookie,
    );
    expect(result.body.code).toBe("OtherProfile");
    for (const path of ["claim", "staff"])
      expect(
        (
          await post(`/customize/clan/${path}`, {
            username: "Alice",
            member: "Bob",
            isStaff: true,
          })
        ).status,
      ).toBe(401);
  });
});

describe("renaming a clan", () => {
  const joinedOn = "2024-03-09";
  /** What the plugin sends after a sync. */
  const sync = async (
    name: string,
    clanName: string,
    clan: { joinedOn?: string; owner?: string } = {},
  ) => {
    await set(name, { clanName });
    const report = { name: clanName, joinedOn, owner: "Alice", ...clan };
    if (await recordClanReport(db, id(name), report))
      await followRename(db, clanName);
  };
  const everyone = ["Alice", ...MEMBERS];
  beforeEach(async () => {
    await db.update(clanReports).set({ joinedOn });
    const alice = await logIn("Alice");
    await alice.claim();
    await alice.setStaff("Bob");
    await db
      .insert(supporters)
      .values({ accountId: OWNER, hasFreeClanPerks: true });
    await alice.savePage({ website: "https://pax.com/" });
    await db.update(clanLooks).set({ status: "approved" });
  });

  test("keeps its page and staff once enough members are in it", async () => {
    const before = await getClan();
    for (const name of everyone.slice(0, -1)) await sync(name, "The Pox");
    // One short of enough.
    const alice = await logIn("Alice");
    expect((await alice.read()).management).toMatchObject({
      role: null,
      canClaim: true,
      renamedFrom: "The Pax",
    });
    expect(await getClan("The Pox")).toBeUndefined();

    await sync(everyone.at(-1)!, "The Pox");
    expect(await getClan("The Pox")).toEqual({ ...before, name: "The Pox" });
    expect(await getClan()).toBeUndefined();
    expect((await alice.read()).management).toMatchObject({
      role: "owner",
      renamedFrom: null,
      staff: [{ username: "Bob", isInClan: true }],
    });
    expect((await request("/clans/The%20Pox")).body.page.links).toEqual({
      website: "https://pax.com/",
    });
    expect(await db.query.clanNameChanges.findMany()).toMatchObject([
      { clanId: before!.id, oldName: "The Pax", newName: "The Pox" },
    ]);
  });

  test("keeps the Discord channels that follow it", async () => {
    const watch = (channelId: string, targetId: string, player = false) => ({
      id: `${channelId} ${targetId}`,
      channelId,
      targetType: player ? ("player" as const) : ("clan" as const),
      targetId,
    });
    await db.insert(discordWatches).values([
      watch("one", "the pax"),
      // From before we stored them in lower case.
      watch("two", "The Pax"),
      watch("both", "the pax"),
      watch("both", "the pox"),
      watch("other", "someone else"),
      watch("player", "the pax", true),
    ]);
    for (const name of everyone) await sync(name, "The Pox");
    const watches = await db.query.discordWatches.findMany();
    expect(watches.map((w) => `${w.channelId}: ${w.targetId}`).sort()).toEqual([
      "both: the pox",
      "one: the pox",
      "other: someone else",
      "player: the pax",
      "two: the pox",
    ]);
  });

  test("can go back to a name it had", async () => {
    for (const name of everyone) await sync(name, "The Pox");
    await db.update(clanReports).set({ reportedAt: daysAgo(2) });
    for (const name of everyone) await sync(name, "The Pax");
    expect(await getOwner()).toBe(OWNER);
    expect(await db.$count(clans)).toBe(1);
  });

  test("isn't leaving for another clan with everyone", async () => {
    for (const name of everyone)
      await sync(name, "Other", { joinedOn: "2026-12-01" });
    const alice = await logIn("Alice");
    expect((await alice.read()).management).toMatchObject({
      canClaim: true,
      renamedFrom: null,
    });
    expect(await getOwner()).toBe(OWNER);
    // Nor when they joined both on the same day.
    await db.update(clanReports).set({ joinedOn: sql`reported_at::date` });
    expect((await alice.read()).management.renamedFrom).toBeNull();
  });

  test("isn't a way into someone else's clan", async () => {
    await db.insert(accounts).values(player("Zed", 126, "Victims"));
    await db.insert(accounts).values(player("Vic", 10, "Victims"));
    await says("Vic", "Zed", { clanName: "Victims" });
    for (const name of everyone) await sync(name, "Victims");
    expect(await getOwner()).toBe(OWNER);
    const alice = await logIn("Alice");
    expect((await alice.claim()).body.management.claim).toBe("pending");
  });

  test("doesn't get rid of a block", async () => {
    await db.update(clans).set({ blockedAt: sql`now()` });
    for (const name of everyone) await sync(name, "The Pox");
    expect((await getClan("The Pox"))?.blockedAt).not.toBeNull();
    const alice = await logIn("Alice");
    expect((await alice.claim()).body.code).toBe("ClanBlocked");
  });

  test.each(["old", "new"])(
    "keeps a claim turned down under the %s name",
    async (turnedDown) => {
      const old = (await getClan())!;
      const next = await lockClan(db, "The Pox");
      await db.insert(clanClaims).values(
        [old, next].map((clan) => ({
          accountId: BOB,
          clanId: clan.id,
          status:
            (clan === old) === (turnedDown === "old")
              ? ("denied" as const)
              : ("pending" as const),
        })),
      );
      for (const name of everyone) await sync(name, "The Pox");
      expect(await db.query.clanClaims.findMany()).toMatchObject([
        { accountId: BOB, clanId: old.id, status: "denied" },
      ]);
    },
  );

  test("takes over claims that wait on the new name", async () => {
    await set("Alice", { clanName: "The Pox" });
    await says("Alice", "Alice", { clanName: "The Pox", joinedOn });
    const alice = await logIn("Alice");
    expect((await alice.claim()).body.management.claim).toBe("pending");
    await set("Bob", { clanName: "The Pox", clanRank: 126 });
    await (await logIn("Bob")).claim();
    await db
      .update(clanClaims)
      .set({ status: "denied" })
      .where(eq(clanClaims.accountId, BOB));
    await set("Bob", { clanRank: 10 });
    const { id: clanId } = (await getClan())!;
    for (const name of everyone) await sync(name, "The Pox");
    expect((await getClan("The Pox"))?.id).toBe(clanId);
    expect(await db.query.clanClaims.findMany()).toMatchObject([
      { accountId: BOB, clanId, status: "denied" },
    ]);
  });
});

test("deleting a profile takes its role along, not the clan", async () => {
  const alice = await logIn("Alice");
  await alice.claim();
  await alice.setStaff("Bob");
  await alice.setStaff("Cat");
  await db.delete(accounts).where(eq(accounts.id, BOB));
  expect((await alice.read()).management.staff).toHaveLength(1);
  await db.delete(accounts).where(eq(accounts.id, OWNER));
  expect(await db.$count(clans)).toBe(1);
  expect(await getOwner()).toBeNull();
});
