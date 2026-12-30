import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createHash, createHmac } from "node:crypto";
import path from "node:path";
import { vi } from "vitest";

import * as schema from "@runeprofile/db";
import { FRONTPAGE_EVENT, SKILLS } from "@runeprofile/runescape";

import { app } from "~/index";
import CardAssets from "~/internal/discord/cards/card-assets.json";
import { refreshEventLeaderboards } from "~/lib/metrics/get-event-leaderboards";

/**
 * Runs the whole API on a small in-memory database and writes down what a
 * request does: the answer, what changed in the database and storage, and the
 * calls to other sites. Everything outside our own code is a stand-in.
 */

/* ---------- stand-ins ---------- */

const client = new PGlite();
const db = pgliteDrizzle(client, { schema, casing: "snake_case" });

vi.mock("cloudflare:workers", () => ({ WorkerEntrypoint: class {} }));
vi.mock("@runeprofile/db", async (original) => ({
  ...(await original<object>()),
  drizzle: () => db,
}));
// Ours changes every few months, and is sometimes null.
vi.mock("@runeprofile/runescape", async (original) => ({
  ...(await original<object>()),
  FRONTPAGE_EVENT: {
    name: "Test Event",
    clogItemIds: [12921, 20997],
    purpleItemIds: [20997],
    launchesAt: null,
  },
}));
// Drawing needs workerd's wasm, so a card is the HTML it is drawn from. Without
// the player's portrait: how a PNG is compressed differs between machines.
vi.mock("@runeprofile/image-renderer", () => ({
  renderPng: async (html: string) =>
    new TextEncoder().encode(html.replace(/data:[^"')]+/g, "data:")),
}));

const NOW = new Date("2026-01-15T12:00:00Z");
const ago = (days: number) =>
  new Date(NOW.getTime() - days * 86_400_000).toISOString();

/** TypeScript doesn't know here that these can be looped over. */
function entries<T>(of: {
  forEach(fn: (value: T, key: string) => void): void;
}) {
  const list: [string, T][] = [];
  of.forEach((value, key) => list.push([key, value]));
  return list;
}

const sha = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
const etagOf = (bytes: Uint8Array) => `"${sha(bytes).slice(0, 12)}"`;

/** A real one, as a card has the player's portrait on it. */
const MODEL = Buffer.from(CardAssets.defaultPlayerModel, "base64");
export const MODEL_ETAG = etagOf(MODEL);

/** Everything a request can change outside the database. */
let world: {
  kv: Map<string, string>;
  bucket: Map<string, { bytes: Uint8Array; type?: string }>;
  edge: Map<string, Response>;
  cookies: Map<string, string>;
  isRateLimited: boolean;
  ids: number;
  log: Note[];
  /** Calls to other sites. */
  calls: Note[];
};
type Note = { what: string; detail?: string };

/**
 * Things that happen at the same time have no order worth recording. Two of the
 * same kind, like two messages to one channel, do: those stay as they came.
 */
const describeNotes = (notes: Note[]) =>
  notes
    .sort((a, b) => (a.what < b.what ? -1 : a.what > b.what ? 1 : 0))
    .map(({ what, detail }) => [what, detail].filter(Boolean).join(" "))
    .join("\n");

const kv = {
  get: async (key: string, options?: string | { type?: string }) => {
    const value = world.kv.get(key) ?? null;
    const type = typeof options === "string" ? options : options?.type;
    return value && type === "json" ? JSON.parse(value) : value;
  },
  put: async (
    key: string,
    value: string,
    options?: { expirationTtl?: number },
  ) => {
    const ttl = options?.expirationTtl;
    world.log.push({
      what: `kv put ${key}${ttl ? ` for ${ttl}s` : ""}`,
      detail: show(value),
    });
    world.kv.set(key, value);
  },
  delete: async (key: string) => {
    world.log.push({ what: `kv delete ${key}` });
    world.kv.delete(key);
  },
};

const bucket = {
  get: async (key: string, options?: { onlyIf?: Headers }) => {
    const file = world.bucket.get(key);
    if (!file) return null;
    const httpEtag = etagOf(file.bytes);
    const meta = { httpEtag, httpMetadata: { contentType: file.type } };
    if (options?.onlyIf?.get("if-none-match") === httpEtag) return meta;
    const { body, arrayBuffer } = new Response(file.bytes as BodyInit);
    return {
      ...meta,
      body,
      arrayBuffer: arrayBuffer.bind(new Response(file.bytes as BodyInit)),
    };
  },
  put: async (
    key: string,
    body: BodyInit,
    options?: { httpMetadata?: { contentType?: string } },
  ) => {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const type = options?.httpMetadata?.contentType;
    world.log.push({ what: `bucket put ${key} ${type} ${summary(bytes)}` });
    world.bucket.set(key, { bytes, type });
  },
  delete: async (keys: string | string[]) => {
    for (const key of [keys].flat()) {
      world.log.push({ what: `bucket delete ${key}` });
      world.bucket.delete(key);
    }
  },
};

const limiter = (name: string) => ({
  limit: async ({ key }: { key: string }) => {
    world.log.push({ what: `rate limit ${name} for ${key}` });
    return { success: !world.isRateLimited };
  },
});

const discordKeys = (await crypto.subtle.generateKey("Ed25519", true, [
  "sign",
  "verify",
])) as CryptoKeyPair;
const toHex = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("hex");

const env = {
  KV: kv,
  BUCKET: bucket,
  V1_RATE_LIMIT: limiter("v1"),
  V1_RATE_LIMIT_KEYED: limiter("v1 keyed"),
  V1_RATE_LIMIT_PARTNER: limiter("v1 partner"),
  SEARCH_RATE_LIMIT: limiter("search"),
  CUSTOMIZE_RATE_LIMIT: limiter("customize"),
  DISCORD_APPLICATION_ID: "test-bot",
  DISCORD_TOKEN: "discord-token",
  DISCORD_PUBLIC_KEY: toHex(
    (await crypto.subtle.exportKey(
      "raw",
      discordKeys.publicKey,
    )) as ArrayBuffer,
  ),
  CLOUDFLARE_ZONE_ID: "zone",
  CLOUDFLARE_API_TOKEN: "cloudflare-token",
  CLAN_REVIEW_WEBHOOK_URL: "https://discord.com/api/webhooks/owner",
  PATREON_CLIENT_ID: "client",
  PATREON_CLIENT_SECRET: "client-secret",
  PATREON_WEBHOOK_SECRET: "webhook-secret",
  PATREON_CAMPAIGN_ID: "campaign",
  PATREON_SUPPORTER_TIER_ID: "supporter-tier",
  PATREON_CLAN_TIER_ID: "clan-tier",
};
/** Overrides for one recording, e.g. to be the production bot. */
let envChanges: Partial<typeof env> = {};

const patreonMember = (userId: string, tiers: string[]) => ({
  type: "member",
  attributes: { full_name: "Pat Reon" },
  relationships: {
    currently_entitled_tiers: { data: tiers.map((id) => ({ id })) },
    user: { data: { id: userId } },
  },
});

/** What other sites answer. Undefined for one that isn't expected. */
function answerFrom(url: URL): Response | undefined {
  const site = url.hostname;
  if (["services.runescape.com", "secure.runescape.com"].includes(site)) {
    const player = url.searchParams.get("player");
    if (player === "Nobody") return new Response("", { status: 404 });
    if (player === "Broken") return new Response("", { status: 503 });
    return Response.json({
      skills: [{ id: 1, name: "Attack", rank: 9, level: 73, xp: 1_000_000 }],
      activities: [{ id: 1, name: "Zulrah", rank: 9, score: 510 }],
    });
  }
  if (site === "api.wiseoldman.net") {
    return Response.json([
      { oldName: "Carol", newName: "Dan", resolvedAt: ago(1) },
    ]);
  }
  if (site === "discord.com") {
    return url.pathname.includes("closed-channel")
      ? Response.json({ code: 50001, message: "No access" }, { status: 403 })
      : Response.json({});
  }
  if (site === "api.cloudflare.com") return Response.json({ success: true });
  if (site === "www.patreon.com") {
    return Response.json(
      url.pathname.endsWith("/token")
        ? { access_token: "patreon-access" }
        : {
            data: { id: "patron-1" },
            included: [patreonMember("patron-1", ["clan-tier"])],
          },
    );
  }
}

async function describeBody(body: unknown) {
  if (typeof body === "string") return show(body);
  if (body instanceof URLSearchParams) {
    return show(JSON.stringify(Object.fromEntries(body)));
  }
  if (!(body instanceof FormData)) return "";
  const parts = entries<string | File>(body).map(async ([name, value]) =>
    typeof value === "string"
      ? `${name} ${show(value)}`
      : `${name} ${value.type} ${summary(new Uint8Array(await value.arrayBuffer()))}`,
  );
  return (await Promise.all(parts)).join("\n");
}

async function callElsewhere(url: string, init: RequestInit = {}) {
  const answer = answerFrom(new URL(url));
  const auth = new Headers(init.headers).get("authorization");
  const note: Note = {
    what: [
      init.method ?? "GET",
      url,
      auth && `(${auth})`,
      !answer && "UNEXPECTED",
    ]
      .filter(Boolean)
      .join(" "),
  };
  world.calls.push(note);
  note.detail = await describeBody(init.body);
  if (!answer) throw new Error(`Unexpected call to ${url}`);
  return answer;
}

/* ---------- the database ---------- */

const accountId = (name: string) => name.toLowerCase().padEnd(28, "0");
export const ID = {
  alice: accountId("alice"),
  bob: accountId("bob"),
  carol: accountId("carol"),
  dan: accountId("dan"),
  /** Not in the database yet. */
  erin: accountId("erin"),
};
type Player = keyof typeof ID;

const token = (name: string) => sha(`token ${name}`);
export const LOGIN_LINK = token("link");
export const EXPIRED_LINK = token("expired");
export const LOGO = "10000000-0000-4000-8000-000000000001.png";
export const BANNER = "10000000-0000-4000-8000-000000000002.jpg";
export const uuid = (n: number) =>
  `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000` as const;

const PET_SNAKELING = 12921;
const TWISTED_BOW = 20997;

/**
 * Alice owns the clan The Pax and pays for its page. Bob is in it, and in her
 * group. Carol pays nothing. Dan stopped playing three days ago.
 */
async function seed() {
  const clan = { clanName: "The Pax", clanIcon: 1 };
  const times = (days: number) => ({
    createdAt: ago(100),
    updatedAt: ago(days),
  });
  await db.insert(schema.accounts).values([
    {
      ...clan,
      ...times(0.5),
      id: ID.alice,
      username: "Alice",
      accountType: 4,
      clanRank: 126,
      clanTitle: "Owner",
      groupName: "The Duo",
      gimGroupSize: 2,
      defaultClogPage: "Zulrah",
    },
    {
      ...clan,
      ...times(1),
      id: ID.bob,
      username: "Bob",
      accountType: 4,
      clanRank: 10,
      clanTitle: "Member",
      groupName: "The Duo",
    },
    { ...times(2), id: ID.carol, username: "Carol", accountType: 0 },
    { ...times(3), id: ID.dan, username: "Dan", accountType: 0 },
  ]);
  await db.insert(schema.supporters).values([
    {
      ...times(5),
      accountId: ID.alice,
      cosmetics: { nameEffect: "ember", backdrop: "arcane-circle" },
      patreonUserId: "patron-1",
      patreonTier: "clan",
      hasPatreonClanPage: true,
    },
    {
      ...times(5),
      accountId: ID.bob,
      isEarlySupporter: true,
      patreonUserId: "patron-1",
      patreonTier: "clan",
    },
  ]);
  await db.insert(schema.clanPages).values({
    ...times(5),
    accountId: ID.alice,
    clanName: "The Pax",
    status: "approved",
    logo: LOGO,
    banner: BANNER,
    links: { discord: "https://discord.gg/pax" },
  });
  await db.insert(schema.skills).values([
    { accountId: ID.alice, name: "Attack", xp: 13_034_431 },
    { accountId: ID.alice, name: "Slayer", xp: 5_000_000 },
    { accountId: ID.bob, name: "Attack", xp: 200_000_000 },
    { accountId: ID.carol, name: "Attack", xp: 1_000_000 },
    { accountId: ID.dan, name: "Attack", xp: 500_000 },
  ]);
  await db.insert(schema.playerSkills).values([
    {
      accountId: ID.alice,
      xp: SKILLS.map(
        (name) => ({ Attack: 13_034_431, Slayer: 5_000_000 })[name] ?? -1,
      ),
    },
    { accountId: ID.bob, xp: [200_000_000] },
    { accountId: ID.carol, xp: [1_000_000] },
    { accountId: ID.dan, xp: [500_000] },
  ]);
  const day = (days: number) => Number(ago(days).slice(8, 10));
  await db.insert(schema.playerHistory).values({
    accountId: ID.alice,
    month: `${ago(4).slice(0, 7)}-01`,
    days: [day(4), day(4), day(2)],
    metrics: [1, 173, 1],
    totals: [12_900_000, 480, 13_000_000],
  });
  await db.insert(schema.items).values([
    { accountId: ID.alice, id: PET_SNAKELING, quantity: 1, createdAt: ago(3) },
    { accountId: ID.alice, id: 12922, quantity: 2, createdAt: ago(20) },
    { accountId: ID.bob, id: TWISTED_BOW, quantity: 1, createdAt: ago(2) },
  ]);
  await db.insert(schema.playerItems).values([
    {
      accountId: ID.alice,
      ids: [PET_SNAKELING, 12922],
      quantities: [1, 2],
      loggedAt: [ago(3), ago(20)],
    },
    {
      accountId: ID.bob,
      ids: [TWISTED_BOW],
      quantities: [1],
      loggedAt: [ago(2)],
    },
  ]);
  await db.insert(schema.quests).values([
    { accountId: ID.alice, id: 6, state: 2 },
    { accountId: ID.alice, id: 10, state: 1 },
  ]);
  await db
    .insert(schema.playerQuests)
    .values({ accountId: ID.alice, started: [10], finished: [6] });
  await db.insert(schema.achievementDiaryTiers).values([
    { accountId: ID.alice, areaId: 0, tier: 0, completedCount: 10 },
    { accountId: ID.alice, areaId: 0, tier: 1, completedCount: 3 },
  ]);
  await db
    .insert(schema.playerDiaries)
    .values({ accountId: ID.alice, tiers: [0, 1], counts: [10, 3] });
  await db
    .insert(schema.combatAchievementTiers)
    .values([{ accountId: ID.alice, id: 1, completedCount: 2 }]);
  await db
    .insert(schema.combatAchievementVarps)
    .values([{ accountId: ID.alice, varps: { "3116": 3 } }]);
  await db.insert(schema.bossRecords).values([
    {
      accountId: ID.alice,
      killCounts: { zulrah: 499, "hunter rumours": 12, "rude name": 5 },
      personalBests: { zulrah: 55.2, "nightmare 3 players": 900 },
      updatedAt: ago(1),
    },
    {
      // No kill counts from the plugin, so theirs come from the hiscores.
      accountId: ID.carol,
      killCounts: {},
      personalBests: {},
      highestKillCounts: { Zulrah: 490 },
      updatedAt: ago(1),
    },
  ]);

  const events = [
    [ID.alice, 3, "new_item_obtained", { itemId: PET_SNAKELING }],
    [ID.alice, 3, "pet_obtained", { itemId: PET_SNAKELING, count: 1 }],
    [ID.bob, 2, "new_item_obtained", { itemId: TWISTED_BOW }],
    [ID.bob, 2, "valuable_drop", { itemId: TWISTED_BOW, value: 1_500_000_000 }],
    [ID.alice, 1, "level_up", { name: "Attack", level: 99 }],
  ] as const;
  const activities = events.map(([account, days, type, data], i) => ({
    id: uuid(i + 1),
    accountId: account,
    type,
    data,
    createdAt: ago(days),
  }));
  await db.insert(schema.activities).values(activities as never);
  await db.insert(schema.clanActivities).values(
    activities.map(({ id, type, createdAt }) => ({
      activityId: id,
      clanName: "the pax",
      activityType: type,
      createdAt,
    })),
  );

  const watch = (
    channelId: string,
    targetType: "clan" | "player",
    targetId: string,
  ) => ({ id: `${channelId} ${targetId}`, channelId, targetType, targetId });
  await db
    .insert(schema.discordWatches)
    .values([
      watch("clan-channel", "clan", "the pax"),
      watch("player-channel", "player", ID.alice),
      watch("player-channel", "player", ID.carol),
      watch("closed-channel", "player", ID.carol),
    ]);
  await db.insert(schema.discordChannelSettings).values({
    channelId: "player-channel",
    settings: { version: 2, format: "embeds" },
  });

  await db.insert(schema.apiKeys).values([
    { id: "key-1", keyHash: sha("standard-key"), name: "Standard" },
    { id: "key-2", keyHash: sha("partner-key"), name: "P", tier: "partner" },
    { id: "key-3", keyHash: sha("old-key"), name: "Old", active: false },
  ]);
  const later = ago(-1);
  await db.insert(schema.profileTokens).values([
    ...(["alice", "bob", "carol", "dan"] as const).map((player) => ({
      tokenHash: sha(token(player)),
      kind: "session" as const,
      accountId: ID[player],
      expiresAt: later,
    })),
    {
      tokenHash: sha(LOGIN_LINK),
      kind: "link",
      accountId: ID.alice,
      expiresAt: later,
    },
    {
      tokenHash: sha(EXPIRED_LINK),
      kind: "link",
      accountId: ID.bob,
      expiresAt: ago(1),
    },
  ]);
}

let tables: { name: string; key: string[] }[];

/** Once, before the first recording. */
export async function start() {
  await migrate(db, {
    migrationsFolder: path.resolve(
      import.meta.dirname,
      "../../../../packages/db/drizzle",
    ),
  });
  // Found by themselves, so a new table is recorded too.
  const found = await client.query<{ name: string; key: string[] }>(`
    select c.relname as name, array_agg(a.attname::text order by a.attnum) as key
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_attribute a on a.attrelid = c.oid and a.attnum = any(i.indkey)
    where i.indisprimary and c.relnamespace = 'public'::regnamespace
    group by c.relname order by c.relname`);
  tables = found.rows;
  // postgres-js answers with the rows themselves, PGlite wraps them.
  const execute = db.execute.bind(db);
  db.execute = (async (query: Parameters<typeof execute>[0]) =>
    (await execute(query)).rows) as never;

  // The database reads this clock as well.
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  await client.exec("set timezone to 'UTC'");
  vi.stubGlobal("fetch", callElsewhere);
  vi.stubGlobal("caches", {
    open: async (name: string) => ({
      match: async (url: string) => world.edge.get(`${name} ${url}`)?.clone(),
      put: async (url: string, response: Response) => {
        world.log.push({ what: `edge cache put ${name}` });
        world.edge.set(`${name} ${url}`, response);
      },
    }),
  });
  vi.spyOn(crypto, "randomUUID").mockImplementation(() =>
    uuid(900 + ++world.ids),
  );
  vi.spyOn(crypto, "getRandomValues").mockImplementation(
    (array) => (array as Uint8Array).fill(++world.ids) as never,
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
}

async function startOver() {
  envChanges = {};
  const file = (bytes: Uint8Array, type: string) => ({ bytes, type });
  const model = "model/gltf-binary";
  world = {
    kv: new Map(),
    bucket: new Map([
      ["alice", file(MODEL, model)],
      ["alice-pet", file(Buffer.from("pet"), model)],
      ["dan", file(Buffer.from("dan"), model)],
      [`clan-images/${LOGO}`, file(Buffer.from("logo"), "image/png")],
      [`clan-images/${BANNER}`, file(Buffer.from("banner"), "image/jpeg")],
    ]),
    edge: new Map(),
    cookies: new Map(),
    isRateLimited: false,
    ids: 0,
    log: [],
    calls: [],
  };
  await client.exec(
    `truncate ${tables.map(({ name }) => `"${name}"`).join()} cascade`,
  );
  await seed();
  // For the row estimates in /metrics.
  await client.exec("analyze accounts, activities");
}

async function readDatabase() {
  const { rows } = await client.query<{
    id: string;
    row: Record<string, unknown>;
  }>(
    tables
      .map(
        ({ name, key }) =>
          `select concat_ws(' ', '${name}', ${key.map((k) => `"${k}"`).join()}) as id, to_jsonb(t) - '{${key.join()}}'::text[] as row from "${name}" t`,
      )
      .join(" union all "),
  );
  return new Map(rows.map(({ id, row }) => [id, row]));
}
type Rows = Awaited<ReturnType<typeof readDatabase>>;

function describeChanges(before: Rows, after: Rows) {
  const ids = [...new Set([...before.keys(), ...after.keys()])].sort();
  return ids.flatMap((id) => {
    const [old, row] = [before.get(id), after.get(id)];
    if (!row) return [`- ${id}`];
    if (!old) return [`+ ${id} ${show(row, Infinity)}`];
    return Object.keys(row).flatMap((column) => {
      const [from, to] = [show(old[column]), show(row[column])];
      return from === to ? [] : [`~ ${id} ${column}: ${from} -> ${to}`];
    });
  });
}

/* ---------- writing it down ---------- */

const MAX_LINE = 100;
/** Longer lists and texts are cut off, with a hash that notices any change. */
const MAX_LIST = 6;
const MAX_TEXT = 300;
const MAX_LINES = 150;

const summary = (value: string | Uint8Array) =>
  `<${value.length} ${typeof value === "string" ? "characters" : "bytes"}, ${sha(value).slice(0, 12)}>`;

/** The order of keys means nothing in JSON. */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, child]) => [key, sortKeys(child)]),
  );
}

function print(
  value: unknown,
  depth: number,
  width: number,
  indent = "",
): string {
  if (typeof value === "string" && value.length > MAX_TEXT) {
    return `${JSON.stringify(value.slice(0, 60))}… ${summary(value)}`;
  }
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "undefined";
  }
  if (depth === 0) return summary(JSON.stringify(value));

  const inner = `${indent}  `;
  const isList = Array.isArray(value);
  const parts = isList
    ? value.map((child) => print(child, depth - 1, width, inner))
    : Object.entries(value).map(
        ([key, child]) =>
          `${JSON.stringify(key)}: ${print(child, depth - 1, width, inner)}`,
      );
  if (isList && parts.length > MAX_LIST) {
    const rest = `… ${parts.length - 2} more ${summary(JSON.stringify(value))}`;
    parts.splice(2, Infinity, rest);
  }
  const [open, close] = isList ? "[]" : "{}";
  const line = `${open}${parts.join(", ")}${close}`;
  if (indent.length + line.length <= width && !line.includes("\n")) {
    return line;
  }
  return `${open}\n${parts.map((part) => `${inner}${part}\n`).join("")}${indent}${close}`;
}

/** Readable JSON. Text that isn't JSON stays as it is. */
function show(value: unknown, width = MAX_LINE) {
  if (typeof value === "string" && /^[{[]/.test(value)) {
    value = JSON.parse(value);
  }
  const sorted = sortKeys(value);
  const full = print(sorted, Infinity, width);
  return full.split("\n").length > MAX_LINES ? print(sorted, 3, width) : full;
}

function describeAnswer({ headers, bytes }: Answer) {
  const type = headers.get("content-type") ?? "";
  if (bytes.length === 0) return "";
  if (type.includes("json")) return show(new TextDecoder().decode(bytes));
  return type.startsWith("text/plain")
    ? new TextDecoder().decode(bytes)
    : summary(bytes);
}

const describeError = (error: unknown) =>
  error instanceof Error
    ? String(error).split("\n")[0]
    : JSON.stringify(error, (key, value) =>
        key === "error_stack" ? undefined : value,
      );

/** Hides what is random or secret, and says whose account an id is. */
function tidy(text: string) {
  const seen: string[] = [];
  for (const [player, id] of Object.entries(ID)) {
    text = text.replaceAll(id, `<id of ${player}>`);
  }
  return text
    .replace(/(patreon-choice=[^;]*\.)[^.;]+/g, "$1<signature>")
    .replace(/\b[0-9a-f]{64}\b/g, (value) => {
      if (!seen.includes(value)) seen.push(value);
      return `<token ${seen.indexOf(value) + 1}>`;
    });
}

/* ---------- requests ---------- */

export type Call = {
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string | FormData;
};
type Answer = { status: number; headers: Headers; bytes: Uint8Array };
/**
 * A request, or something that has to happen first. As a function it gets the
 * JSON of the previous answer.
 */
export type Step =
  | Call
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  | ((previous: any) => Call | void | Promise<Call | void>);

export const get = (path: string, headers?: Call["headers"]): Call => ({
  method: "GET",
  path,
  headers,
});
export const del = (path: string): Call => ({ method: "DELETE", path });
export const post = (path: string, body?: unknown): Call => ({
  method: "POST",
  path,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
export const postForm = (
  path: string,
  fields: Record<string, string | File>,
): Call => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return { method: "POST", path, body };
};

/** Signed like Discord signs them. */
export async function interaction(body: object): Promise<Call> {
  const text = JSON.stringify(body);
  const signature = await crypto.subtle.sign(
    "Ed25519",
    discordKeys.privateKey,
    new TextEncoder().encode(`0${text}`),
  );
  return {
    method: "POST",
    path: "/discord",
    body: text,
    headers: {
      "x-signature-ed25519": toHex(signature),
      "x-signature-timestamp": "0",
    },
  };
}

/** Signed like Patreon signs them. */
export function patreonNews(event: string, userId: string, tiers: string[]) {
  const body = JSON.stringify({ data: patreonMember(userId, tiers) });
  const signature = createHmac("md5", env.PATREON_WEBHOOK_SECRET)
    .update(body)
    .digest("hex");
  const headers = {
    "x-patreon-event": event,
    "x-patreon-signature": signature,
  };
  return { method: "POST", path: "/patreon/webhook", body, headers };
}

export const logIn = (player: Exclude<Player, "erin">) => () =>
  void world.cookies.set("__Host-session", token(player));
export const hitRateLimit = () => void (world.isRateLimited = true);
export const setEnv = (changes: Partial<typeof env>) => () =>
  void (envChanges = changes);
export const empty = (table: "supporters" | "clan_pages") => async () => {
  await client.exec(`delete from ${table}`);
};
/** What the cron does every ten minutes. */
export const countEvent = () =>
  refreshEventLeaderboards(db as never, kv as never, FRONTPAGE_EVENT);

/* ---------- which routes there are ---------- */

/** Without middleware. A mounted app is one route, as we can't look into it. */
const isRoute = ({ path }: { path: string }) =>
  !path.endsWith("*") ||
  !app.routes.some(
    (other) =>
      !other.path.endsWith("*") && other.path.startsWith(path.slice(0, -1)),
  );
const nameRoute = ({ method, path }: { method: string; path: string }) =>
  `${method} ${path}`;
export const routes = [...new Set(app.routes.filter(isRoute).map(nameRoute))];

/** The routes that gave an answer that isn't an error. */
export const answered = new Set<string>();
/** Requests that were answered with an account id. Has to stay empty. */
export const leaks: string[] = [];

function check({ method, path }: Call, { status, headers, bytes }: Answer) {
  if (status < 400) {
    const [handlers] = app.router.match(method, path.split("?")[0]!);
    const names = handlers.map(([[, route]]) => nameRoute(route));
    const route = names.find((name) => routes.includes(name));
    if (route) answered.add(route);
  }
  const text =
    JSON.stringify(entries<string>(headers)) + new TextDecoder().decode(bytes);
  if (Object.values(ID).some((id) => text.includes(id))) {
    leaks.push(`${method} ${path}`);
  }
}

async function send(call: Call): Promise<{ answer: Answer; text: string }> {
  world.log = [];
  world.calls = [];
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const before = await readDatabase();

  const background: Promise<unknown>[] = [];
  const cookie = [...world.cookies].map((pair) => pair.join("=")).join("; ");
  const response = await app.request(
    `https://api.runeprofile.com${call.path}`,
    {
      ...call,
      headers: {
        "cf-connecting-ip": "192.0.2.1",
        ...(cookie && { cookie }),
        ...call.headers,
      },
    },
    { ...env, ...envChanges },
    {
      waitUntil: (work: Promise<unknown>) => void background.push(work),
      passThroughOnException: () => {},
      props: {},
    } as never,
  );
  const answer = {
    status: response.status,
    headers: response.headers,
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
  while (background.length > 0) {
    for (const work of await Promise.allSettled(background.splice(0))) {
      if (work.status === "rejected") console.error(work.reason);
    }
  }
  check(call, answer);

  for (const line of response.headers.getSetCookie()) {
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
    if (value) world.cookies.set(name!, value);
    else world.cookies.delete(name!);
  }
  // Something that went wrong without the answer showing it.
  if (answer.status < 400) {
    for (const args of errors.mock.calls) {
      world.log.push({
        what: `logged error ${args.map(describeError).join(" ")}`,
      });
    }
  }
  errors.mockRestore();

  const head = entries<string>(response.headers).map(
    ([key, value]) => `${key}: ${value}`,
  );
  const blocks = [
    [`${call.method} ${call.path}`, String(answer.status), ...head].join("\n"),
    describeAnswer(answer),
    describeChanges(before, await readDatabase()).join("\n"),
    describeNotes(world.log),
    describeNotes(world.calls),
  ];
  return { answer, text: blocks.filter(Boolean).join("\n\n") };
}

/** Runs the steps on a fresh database and describes all that happened. */
export async function play(steps: Step[]) {
  await startOver();
  const texts: string[] = [];
  let previous: unknown;
  for (const step of steps) {
    const call = typeof step === "function" ? await step(previous) : step;
    if (!call) continue;
    const { answer, text } = await send(call);
    texts.push(text);
    if (answer.headers.get("content-type")?.includes("json")) {
      previous = JSON.parse(new TextDecoder().decode(answer.bytes));
    }
  }
  return `${tidy(texts.join(`\n\n${"-".repeat(80)}\n\n`))}\n`;
}
