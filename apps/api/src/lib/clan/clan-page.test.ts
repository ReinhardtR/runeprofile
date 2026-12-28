import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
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
  clanLooks,
  clanStaff,
  clans,
  giveClan,
  lockClan,
  supporters,
} from "@runeprofile/db";

import { clanImagesRouter } from "~/internal/routes/clan-images";
import { clansRouter } from "~/internal/routes/clans";
import { customizeRouter } from "~/internal/routes/customize";
import { profilesRouter } from "~/internal/routes/profiles";
import { errorHandler, newRouter } from "~/lib/helpers";
import { deleteProfile } from "~/lib/profiles/delete-profile";
import { linkPatreon, unlinkPatreon } from "~/lib/supporters/supporters";

const pglite = pgliteDrizzle(new PGlite(), { schema, casing: "snake_case" });
const db = pglite as unknown as Database;
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<typeof import("@runeprofile/db")>()),
  drizzle: () => db,
}));

const OWNER = "a".repeat(28);
const DEPUTY = "b".repeat(28);

let discord: MockInstance<typeof fetch>;
const files = new Map<string, ArrayBuffer>();
const bucket = {
  put: async (key: string, body: ArrayBuffer) => void files.set(key, body),
  get: async (key: string) =>
    files.has(key) ? { body: files.get(key) } : null,
  delete: async (keys: string | string[]) =>
    [keys].flat().forEach((key) => files.delete(key)),
} as unknown as R2Bucket;
const env = {
  CUSTOMIZE_RATE_LIMIT: { limit: async () => ({ success: true }) },
  BUCKET: bucket,
  CLAN_REVIEW_WEBHOOK_URL: "https://discord.com/api/webhooks/1/secret",
} as unknown as Env;

const app = newRouter()
  .onError(errorHandler)
  .route("/customize", customizeRouter)
  .route("/profiles", profilesRouter)
  .route("/clans", clansRouter)
  .route("/clan-images", clanImagesRouter);
const request = async (path: string, init?: RequestInit) => {
  const response = await app.request(path, init, env, {
    waitUntil: () => {},
    passThroughOnException: () => {},
  } as never);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (await response.json()) as any };
};

async function logIn(id: string) {
  const link = await request("/customize/link", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, page: "clan" }),
  });
  const url = new URL(link.body.url);
  expect(url.pathname).toBe("/customize/clan");
  const response = await app.request(
    "/customize/session",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: url.hash.slice(1) }),
    },
    env,
  );
  return response.headers.getSetCookie()[0]!.split(";")[0]!;
}

function png(width = 256, height = 256) {
  const view = new DataView(new ArrayBuffer(40));
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].forEach((byte, i) =>
    view.setUint8(i, byte),
  );
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([view.buffer], "logo.png");
}
function jpeg(width = 1184, height = 720) {
  const view = new DataView(new ArrayBuffer(40));
  view.setUint16(0, 0xffd8);
  view.setUint16(2, 0xffe0); // A segment before the one with the size.
  view.setUint16(4, 6);
  view.setUint16(10, 0xffc0);
  view.setUint16(12, 17);
  view.setUint16(15, height);
  view.setUint16(17, width);
  return new File([view.buffer], "banner.jpg");
}

function save(
  cookie: string,
  fields: Record<string, string | File> = {},
  username = "Owner",
) {
  const body = new FormData();
  body.set("username", username);
  body.set("links", "{}");
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return request("/customize/clan", {
    method: "POST",
    headers: { cookie },
    body,
  });
}
const read = (cookie: string) =>
  request("/customize/clan", { headers: { cookie } });
const publicPage = async (name = "The Pax") =>
  (await request(`/clans/${encodeURIComponent(name)}`)).body.page;
const setStatus = (status: "approved" | "blocked") =>
  db.update(clanLooks).set({ status });
const setTier = (patreonTier: "clan" | "supporter" | null) =>
  db.update(supporters).set({ patreonTier });

const own = (accountId: string, clanName = "The Pax") =>
  db.transaction(async (tx) =>
    giveClan(tx, await lockClan(tx, clanName), accountId),
  );
/** A page that was approved, made by the clan's owner. */
const addPage = async (accountId: string, clanName: string) => {
  await own(accountId, clanName);
  const clan = await lockClan(db, clanName);
  await db
    .insert(clanLooks)
    .values({ clanId: clan.id, sponsorId: accountId, status: "approved" });
};

beforeAll(async () => {
  await migrate(pglite, { migrationsFolder: "../../packages/db/drizzle" });
});
beforeEach(async () => {
  files.clear();
  const clan = { accountType: 0, clanName: "The Pax", clanIcon: 1 };
  await db.insert(accounts).values([
    {
      id: OWNER,
      username: "Owner",
      ...clan,
      clanRank: 126,
      clanTitle: "Owner",
    },
    {
      id: DEPUTY,
      username: "Deputy",
      ...clan,
      clanRank: 125,
      clanTitle: "Dep",
    },
  ]);
  await db.insert(supporters).values([
    { accountId: OWNER, patreonUserId: "u1", patreonTier: "clan" },
    { accountId: DEPUTY, patreonUserId: "u2", patreonTier: "clan" },
  ]);
  await own(OWNER);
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
});

describe("who can change a clan's page", () => {
  test("only someone logged in, for the profile they see", async () => {
    expect((await save("")).status).toBe(401);
    const cookie = await logIn(OWNER);
    expect((await save(cookie, {}, "Deputy")).body.code).toBe("OtherProfile");
  });

  test("only an owner who claimed the clan", async () => {
    await db.delete(clans);
    const cookie = await logIn(OWNER);
    expect((await read(cookie)).body.clan.canEdit).toBe(false);
    expect((await save(cookie)).body.code).toBe("NotClanEditor");
    await own(OWNER);
    expect((await save(cookie)).body.status).toBe("pending");
  });

  test("not another member", async () => {
    const result = await save(await logIn(DEPUTY), {}, "Deputy");
    expect([result.status, result.body.code]).toEqual([403, "NotClanEditor"]);
  });

  test("or someone with permission, for as long as they have it", async () => {
    const cookie = await logIn(DEPUTY);
    const getPluginInfo = async (id: string) =>
      (await request(`/profiles/accounts/${id}`)).body.canCustomizeClan;
    expect(await getPluginInfo(OWNER)).toBe(true);
    expect(await getPluginInfo(DEPUTY)).toBe(false);

    const { id: clanId } = await lockClan(db, "The Pax");
    const setEditor = async (isStaff: boolean) => {
      await db.delete(clanStaff);
      if (isStaff)
        await db.insert(clanStaff).values({ accountId: DEPUTY, clanId });
    };
    await setEditor(true);
    expect(await getPluginInfo(DEPUTY)).toBe(true);
    expect((await save(cookie, {}, "Deputy")).body.status).toBe("pending");
    await setStatus("approved");
    expect(await publicPage()).not.toBeNull();

    // It isn't the perks, and it needs a clan.
    await setTier(null);
    expect((await save(cookie, {}, "Deputy")).body.code).toBe(
      "ClanSupportRequired",
    );
    await setTier("clan");
    // The page is the clan's, so it stays when they lose the role.
    await setEditor(false);
    expect((await save(cookie, {}, "Deputy")).body.code).toBe("NotClanEditor");
    expect(await publicPage()).not.toBeNull();
    await setEditor(true);
    await db.update(accounts).set({ clanName: null });
    expect(await getPluginInfo(DEPUTY)).toBe(false);
    expect((await save(cookie, {}, "Deputy")).body.code).toBe("NotClanEditor");
  });

  test("only with the clan tier, or clan perks from an admin", async () => {
    const cookie = await logIn(OWNER);
    for (const tier of ["supporter", null] as const) {
      await setTier(tier);
      const result = await save(cookie, { logo: png() });
      expect([result.status, result.body.code]).toEqual([
        403,
        "ClanSupportRequired",
      ]);
    }
    expect(files.size).toBe(0);
    await db.update(supporters).set({ hasFreeClanPerks: true });
    expect((await save(cookie)).status).toBe(200);
  });

  test("never answers with the account id", async () => {
    const cookie = await logIn(OWNER);
    const answers = [await save(cookie), await read(cookie)];
    await setStatus("approved");
    answers.push(await request("/clans/The%20Pax"));
    expect(JSON.stringify(answers)).not.toContain(OWNER);
  });
});

describe("approval", () => {
  test("nothing shows before it, and later changes show right away", async () => {
    const cookie = await logIn(OWNER);
    expect((await read(cookie)).body.status).toBeNull();
    const links = JSON.stringify({ discord: "discord.gg/pax" });
    expect((await save(cookie, { links })).body.status).toBe("pending");
    expect(await publicPage()).toBeNull();

    await setStatus("approved");
    expect(await publicPage()).toEqual({
      logo: null,
      banner: null,
      links: { discord: "https://discord.gg/pax" },
    });
    const next = JSON.stringify({ twitch: "twitch.tv/pax" });
    expect((await save(cookie, { links: next })).body.status).toBe("approved");
    expect((await publicPage("the pax")).links).toEqual({
      twitch: "https://twitch.tv/pax",
    });
  });

  test("is asked for in our Discord once for each clan", async () => {
    const cookie = await logIn(OWNER);
    await save(cookie);
    await save(cookie);
    await setStatus("approved");
    await save(cookie);
    expect(discord).toHaveBeenCalledTimes(1);
    const body = JSON.parse(discord.mock.calls[0]![1]!.body as string);
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(
      body.embeds[0].fields.map((f: { value: string }) => f.value),
    ).toEqual(["The Pax", "Owner"]);
    expect(JSON.stringify(body)).not.toContain(OWNER);

    // Another clan, with Discord down: it still saves, and the log has no URL.
    await db.update(accounts).set({ clanName: "Other" });
    await own(OWNER, "Other");
    discord.mockResolvedValue(new Response(null, { status: 404 }));
    expect((await save(cookie)).body.status).toBe("pending");
    expect(discord).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "webhooks",
    );
  });

  test("a blocked page is hidden and can't be changed", async () => {
    const cookie = await logIn(OWNER);
    await save(cookie);
    await setStatus("blocked");
    expect(await publicPage()).toBeNull();
    const result = await save(cookie, { logo: png() });
    expect(result.body.code).toBe("ClanPageBlocked");
    expect(files.size).toBe(0);

    // Not by someone else who runs the clan either.
    await db
      .update(accounts)
      .set({ clanRank: 126 })
      .where(eq(accounts.id, DEPUTY));
    await own(DEPUTY);
    const next = await save(await logIn(DEPUTY), {}, "Deputy");
    expect(next.body.code).toBe("ClanPageBlocked");
  });

  test("it is for one clan, so another one needs it again", async () => {
    const cookie = await logIn(OWNER);
    await save(cookie);
    await setStatus("approved");
    await db.update(accounts).set({ clanName: "Other" });
    await own(OWNER, "Other");
    expect(await publicPage("Other")).toBeNull();
    expect(await publicPage("The Pax")).toBeNull();
    expect((await read(cookie)).body.status).toBeNull();
    expect((await save(cookie)).body.status).toBe("pending");
    expect(await publicPage("Other")).toBeNull();
  });

  test("the page goes when support ends, and comes back", async () => {
    await save(await logIn(OWNER));
    await setStatus("approved");
    await setTier("supporter");
    expect(await publicPage()).toBeNull();
    await setTier("clan");
    expect(await publicPage()).not.toBeNull();
    const own = eq(accounts.id, OWNER);
    // Paying for it doesn't take a role, but does take being in the clan.
    await db.update(accounts).set({ clanRank: 0 }).where(own);
    expect(await publicPage()).not.toBeNull();
    await db.update(accounts).set({ clanName: "Other" }).where(own);
    expect(await publicPage()).toBeNull();
    await db
      .update(accounts)
      .set({ clanName: "The Pax", banned: true })
      .where(own);
    expect(await publicPage()).toBeNull();
  });

  test("the next owner takes the page over", async () => {
    const cookie = await logIn(OWNER);
    const links = JSON.stringify({ discord: "discord.gg/pax" });
    await save(cookie, { links });
    await setStatus("approved");
    await db
      .update(accounts)
      .set({ clanRank: 0 })
      .where(eq(accounts.id, OWNER));
    await db
      .update(accounts)
      .set({ clanRank: 126 })
      .where(eq(accounts.id, DEPUTY));
    await own(DEPUTY);
    expect((await save(cookie)).body.code).toBe("NotClanEditor");

    const deputy = await logIn(DEPUTY);
    expect((await read(deputy)).body).toMatchObject({
      status: "approved",
      sharedBy: "Owner",
      page: { links: { discord: "https://discord.gg/pax" } },
    });
    // Once the old owner stops paying, theirs can.
    await db
      .update(supporters)
      .set({ patreonTier: null })
      .where(eq(supporters.accountId, OWNER));
    expect(await publicPage()).toBeNull();
    const saved = await save(deputy, { links }, "Deputy");
    expect(saved.body).toMatchObject({ status: "approved", sharedBy: null });
    expect(await publicPage()).not.toBeNull();
  });
});

describe("two profiles on one Patreon", () => {
  const links = JSON.stringify({ discord: "discord.gg/pax" });
  /** Whose clan page the Patreon covers. */
  const getCovered = async () =>
    (
      await db.query.clanLooks.findFirst({
        where: eq(clanLooks.patreonUserId, "u1"),
      })
    )?.sponsorId;
  const share = async () => {
    await db.update(supporters).set({ patreonUserId: "u1" });
    // The deputy has a clan of their own.
    await db
      .update(accounts)
      .set({ clanName: "Second", clanRank: 126 })
      .where(eq(accounts.id, DEPUTY));
    await own(DEPUTY, "Second");
  };

  test("pay for one clan page, which can move", async () => {
    await share();
    const [owner, deputy] = [await logIn(OWNER), await logIn(DEPUTY)];
    expect((await read(deputy)).body).toMatchObject({
      hasClanPerks: true,
      elsewhere: null,
      patreon: { otherProfiles: ["Owner"] },
    });
    await save(owner, { links });
    await setStatus("approved");
    expect((await read(owner)).body.isCovered).toBe(true);

    expect((await read(deputy)).body.elsewhere).toBe("Owner");
    const refused = await save(deputy, { logo: png() }, "Deputy");
    expect([refused.status, refused.body.code]).toEqual([
      409,
      "ClanPageElsewhere",
    ]);
    expect(files.size).toBe(0);
    expect(await publicPage()).not.toBeNull();

    const moved = await save(deputy, { move: "true" }, "Deputy");
    expect(moved.body).toMatchObject({ status: "pending", elsewhere: null });
    await setStatus("approved");
    expect(await publicPage()).toBeNull();
    expect(await publicPage("Second")).not.toBeNull();

    // And back. It was approved before, so it shows right away.
    expect((await read(owner)).body).toMatchObject({
      status: "approved",
      isCovered: false,
      elsewhere: "Deputy",
    });
    await save(owner, { links, move: "true" });
    expect(await publicPage()).not.toBeNull();
    expect(await publicPage("Second")).toBeNull();
    expect(JSON.stringify((await read(owner)).body)).not.toContain(DEPUTY);
  });

  test("can't both get one by connecting later", async () => {
    await share();
    await addPage(OWNER, "The Pax");
    await addPage(DEPUTY, "Second");
    await linkPatreon(db, OWNER, { userId: "u1", tier: "clan" });
    await linkPatreon(db, DEPUTY, { userId: "u1", tier: "clan" });
    expect(await publicPage()).not.toBeNull();
    expect(await publicPage("Second")).toBeNull();
    // Connecting again keeps it, and the other one can take over once it's free.
    await linkPatreon(db, OWNER, { userId: "u1", tier: "clan" });
    expect(await publicPage()).not.toBeNull();
    await unlinkPatreon(db, OWNER);
    expect(await publicPage()).toBeNull();
    const cookie = await logIn(DEPUTY);
    expect((await read(cookie)).body).toMatchObject({
      isCovered: false,
      elsewhere: null,
    });
    await save(cookie, {}, "Deputy");
    expect(await publicPage("Second")).not.toBeNull();
    // The database holds the line too.
    await expect(
      db.update(clanLooks).set({ patreonUserId: "u1" }),
    ).rejects.toThrow();
  });

  test("free clan perks don't take it when connecting", async () => {
    await share();
    await addPage(OWNER, "The Pax");
    await addPage(DEPUTY, "Second");
    const setFree = (hasFreeClanPerks: boolean) =>
      db
        .update(supporters)
        .set({ hasFreeClanPerks })
        .where(eq(supporters.accountId, OWNER));
    const patreon = { userId: "u1", tier: "clan" } as const;
    await setFree(true);
    await linkPatreon(db, OWNER, patreon);
    await linkPatreon(db, DEPUTY, patreon);
    expect(await publicPage()).not.toBeNull();
    expect(await publicPage("Second")).not.toBeNull();

    // Or keep it, when they were given later.
    await unlinkPatreon(db, DEPUTY);
    await setFree(false);
    await linkPatreon(db, OWNER, patreon);
    expect(await getCovered()).toBe(OWNER);
    await setFree(true);
    await linkPatreon(db, DEPUTY, patreon);
    expect(await publicPage("Second")).not.toBeNull();
    expect(await publicPage()).not.toBeNull();
  });

  test("free clan perks leave the Patreon for the other one", async () => {
    await share();
    await save(await logIn(OWNER));
    await db
      .update(supporters)
      .set({ hasFreeClanPerks: true })
      .where(eq(supporters.accountId, OWNER));
    const deputy = await logIn(DEPUTY);
    expect((await read(deputy)).body.elsewhere).toBeNull();
    await save(deputy, {}, "Deputy");
    await setStatus("approved");
    expect(await publicPage()).not.toBeNull();
    expect(await publicPage("Second")).not.toBeNull();
    expect(await getCovered()).toBe(DEPUTY);
  });

  test("a page lost to another Patreon comes back with a save", async () => {
    await save(await logIn(OWNER));
    await setStatus("approved");
    expect(await publicPage()).not.toBeNull();
    // From another Patreon, which already covers the clan of someone else.
    await db
      .update(accounts)
      .set({ clanName: "Second", clanRank: 126 })
      .where(eq(accounts.id, DEPUTY));
    await addPage(DEPUTY, "Second");
    await linkPatreon(db, DEPUTY, { userId: "u2", tier: "clan" });
    await linkPatreon(db, OWNER, { userId: "u2", tier: "clan" });
    expect(await publicPage()).toBeNull();
    expect(await publicPage("Second")).not.toBeNull();
    expect(await getCovered()).toBeUndefined();
  });

  test("can move to a Patreon whose other profile had a page before", async () => {
    const setOld = (id: string, patreonUserId: string) =>
      db
        .update(supporters)
        .set({ patreonUserId, hasPatreonClanPage: true })
        .where(eq(supporters.accountId, id));
    await setOld(OWNER, "u1");
    await setOld(DEPUTY, "u2");
    await unlinkPatreon(db, DEPUTY);
    const linked = await linkPatreon(db, DEPUTY, {
      userId: "u1",
      tier: "clan",
    });
    expect(linked.isNew).toBe(true);
  });

  test("both can look after the same clan", async () => {
    await db.update(supporters).set({ patreonUserId: "u1" });
    await db.insert(clanStaff).values({
      accountId: DEPUTY,
      clanId: (await lockClan(db, "The Pax")).id,
    });
    await save(await logIn(OWNER));
    await setStatus("approved");
    const deputy = await logIn(DEPUTY);
    expect((await read(deputy)).body).toMatchObject({
      sharedBy: "Owner",
      elsewhere: null,
    });
    await unlinkPatreon(db, OWNER);
    expect(await publicPage()).toBeNull();
    await save(deputy, {}, "Deputy");
    expect(await publicPage()).not.toBeNull();
    expect(await getCovered()).toBe(DEPUTY);
  });
});

describe("pictures", () => {
  test("are stored, served, kept, replaced and taken off", async () => {
    const cookie = await logIn(OWNER);
    const first = await save(cookie, { logo: png(), banner: jpeg() });
    const { logo, banner } = first.body.page;
    expect([...files.keys()].sort()).toEqual(
      [`clan-images/${logo}`, `clan-images/${banner}`].sort(),
    );
    const served = await app.request(`/clan-images/${logo}`, {}, env);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");

    expect((await save(cookie)).body.page).toEqual(first.body.page);

    const second = await save(cookie, { logo: png(), banner: "" });
    expect(second.body.page.banner).toBeNull();
    expect(second.body.page.logo).not.toBe(logo);
    expect([...files.keys()]).toEqual([`clan-images/${second.body.page.logo}`]);
    expect((await app.request(`/clan-images/${logo}`, {}, env)).status).toBe(
      404,
    );
  });

  test("of another type or size are refused, leaving nothing behind", async () => {
    const cookie = await logIn(OWNER);
    const html = new File(["<script>alert(1)</script>".repeat(4)], "a.png", {
      type: "image/png",
    });
    const cut = new File([new Uint8Array([0xff, 0xd8, 0xff])], "a.jpg");
    for (const fields of [
      { logo: html },
      { logo: jpeg() },
      { logo: png(5000, 5000) },
      { logo: png(), banner: png() },
      { logo: png(), banner: jpeg(100, 100) },
      { banner: cut },
    ]) {
      const result = await save(cookie, fields as Record<string, File>);
      expect([result.status, result.body.code]).toEqual([400, "InvalidImage"]);
    }
    const big = new File([new Uint8Array(1024 * 1024 + 1)], "a.png");
    expect((await save(cookie, { logo: big })).status).toBe(400);
    expect(files.size).toBe(0);
    expect(await db.query.clanLooks.findMany()).toEqual([]);
  });

  test("only files of clan pages are served", async () => {
    files.set("alice", new ArrayBuffer(1));
    for (const path of ["alice", "..%2Falice", "clan-images%2Fx.png"])
      expect((await app.request(`/clan-images/${path}`, {}, env)).status).toBe(
        400,
      );
  });

  test("stay with the clan when its maker deletes their profile", async () => {
    await save(await logIn(OWNER), { logo: png(), banner: jpeg() });
    const deleted = await deleteProfile(db, bucket, OWNER);
    expect(deleted).toEqual({ username: "Owner" });
    expect(files.size).toBe(2);
    expect(await db.query.clanLooks.findMany()).toMatchObject([
      { sponsorId: null },
    ]);
    expect(await publicPage()).toBeNull();
  });
});

test("links to other places are refused", async () => {
  const cookie = await logIn(OWNER);
  for (const links of ['{"discord":"evil.com"}', "not json"])
    expect((await save(cookie, { links })).status).toBe(400);
});
