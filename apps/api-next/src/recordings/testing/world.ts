import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import { vi } from "vitest";

import { DEFAULT_MODEL } from "../../discord/cards/draw.ts";
import { show, summary } from "./describe.ts";
import { BANNER, ID, LOGO, NOW, ago, sha, token, uuid } from "./seed.ts";

/** Stand-ins for all that is outside our code and our database. */

interface Note {
  readonly what: string;
  readonly detail?: string;
}
interface File {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly type?: string | undefined;
}

const file = (text: string, type: string): File => ({
  bytes: new TextEncoder().encode(text),
  type,
});

const GLB = "model/gltf-binary";

const etagOf = (bytes: Uint8Array) => `"${sha(bytes).slice(0, 12)}"`;
export const MODEL_ETAG = etagOf(DEFAULT_MODEL);

const newWorld = () => ({
  kv: new Map<string, string>(),
  bucket: new Map([
    // One that can be drawn on a card.
    ["alice", { bytes: new Uint8Array(DEFAULT_MODEL), type: GLB }],
    ["alice-pet", file("pet", GLB)],
    ["dan", file("dan", GLB)],
    [`clan-images/${LOGO}`, file("logo", "image/png")],
    [`clan-images/${BANNER}`, file("banner", "image/jpeg")],
  ]),
  edge: new Map<string, Response>(),
  /** What the browser has. */
  cookies: new Map<string, string>(),
  isRateLimited: false,
  ids: 0,
  log: new Array<Note>(),
  /** Calls to other sites. */
  calls: new Array<Note>(),
});

let world = newWorld();
export const startOver = () => {
  world = newWorld();
};
export const hitRateLimit = () => {
  world.isRateLimited = true;
};

/** As if we did it ourselves. Null takes it out. */
export const setInKv = (key: string, value: string | null) => {
  if (value === null) world.kv.delete(key);
  else world.kv.set(key, value);
};

/** As if another version of the API answered this a moment ago. */
export const keepInEdgeCache = (name: string, path: string) =>
  void world.edge.set(
    `${name} https://api.runeprofile.com${path}`,
    Response.json("from another version"),
  );

/** As if all of it is too old. */
export const emptyEdgeCache = () => world.edge.clear();

/** As if they opened the link of the plugin before. */
export const logIn = (player: Exclude<keyof typeof ID, "erin">) => () =>
  void world.cookies.set("__Host-session", token(ID[player]));

export const cookieHeader = (): Record<string, string> =>
  world.cookies.size === 0
    ? {}
    : { cookie: [...world.cookies].map((pair) => pair.join("=")).join("; ") };

export const keepCookies = (headers: Headers) => {
  for (const line of headers.getSetCookie()) {
    const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
    if (value) world.cookies.set(name, value);
    else world.cookies.delete(name);
  }
};

/** Which things happened since the last time. */
export const takeNotes = () =>
  [world.log, world.calls]
    .map((notes) => describeNotes(notes.splice(0)))
    .filter(Boolean)
    .join("\n\n");

/**
 * Things that happen at the same time have no order worth recording. Two of the
 * same kind, like two messages to one channel, do: those stay as they came.
 */
const describeNotes = (notes: ReadonlyArray<Note>) =>
  notes
    .toSorted((a, b) => (a.what < b.what ? -1 : a.what > b.what ? 1 : 0))
    .map(({ what, detail }) => [what, detail].filter(Boolean).join(" "))
    .join("\n");

export const note = (what: string, detail?: string) =>
  void world.log.push(detail === undefined ? { what } : { what, detail });

const KV = {
  get: async (key: string) => world.kv.get(key) ?? null,
  put: async (
    key: string,
    value: string,
    { expirationTtl }: { readonly expirationTtl?: number } = {},
  ) => {
    const ttl = expirationTtl ? ` for ${expirationTtl}s` : "";
    note(`kv put ${key}${ttl}`, show(value));
    world.kv.set(key, value);
  },
  delete: async (key: string) => {
    note(`kv delete ${key}`);
    world.kv.delete(key);
  },
};

const BUCKET = {
  head: async (key: string) => {
    const file = world.bucket.get(key);
    return file ? { etag: sha(file.bytes) } : null;
  },
  get: async (key: string, options?: { readonly onlyIf?: Headers }) => {
    const file = world.bucket.get(key);
    if (!file) return null;
    const httpEtag = etagOf(file.bytes);
    const meta = {
      etag: sha(file.bytes),
      size: file.bytes.length,
      httpEtag,
      httpMetadata: { contentType: file.type },
    };
    return options?.onlyIf?.get("if-none-match") === httpEtag
      ? meta
      : {
          ...meta,
          body: new Response(file.bytes).body,
          arrayBuffer: async () => file.bytes.buffer,
        };
  },
  put: async (
    key: string,
    body: BodyInit,
    options?: { readonly httpMetadata?: { readonly contentType?: string } },
  ) => {
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const type = options?.httpMetadata?.contentType;
    note(`bucket put ${key} ${type} ${summary(bytes)}`);
    world.bucket.set(key, { bytes, type });
  },
  delete: async (keys: string | ReadonlyArray<string>) => {
    for (const key of [keys].flat()) {
      note(`bucket delete ${key}`);
      world.bucket.delete(key);
    }
  },
};

const patreonMember = (userId: string, tiers: ReadonlyArray<string>) => ({
  type: "member",
  attributes: { full_name: "Pat Reon" },
  relationships: {
    currently_entitled_tiers: { data: tiers.map((id) => ({ id })) },
    user: { data: { id: userId } },
  },
});

/** What other sites answer. Nothing for one that isn't expected. */
const answerFrom = (url: URL): Response | undefined => {
  switch (url.hostname) {
    case "services.runescape.com":
    case "secure.runescape.com": {
      const player = url.searchParams.get("player");
      if (player === "Nobody") return new Response("", { status: 404 });
      if (player === "Broken") return new Response("", { status: 503 });
      return Response.json({
        skills: [{ id: 1, name: "Attack", rank: 9, level: 73, xp: 1_000_000 }],
        activities: [{ id: 1, name: "Zulrah", rank: 9, score: 510 }],
      });
    }
    case "api.wiseoldman.net":
      return Response.json([
        { oldName: "Carol", newName: "Dan", resolvedAt: ago(1) },
      ]);
    case "discord.com":
      return Response.json({});
    case "api.cloudflare.com":
      return Response.json({ success: true });
    case "www.patreon.com":
      return Response.json(
        url.pathname.endsWith("/token")
          ? { access_token: "patreon-access" }
          : {
              data: { id: "patron-1" },
              included: [patreonMember("patron-1", ["clan-tier"])],
            },
      );
  }
};

const describeBody = async (body: unknown, type: string | null) => {
  if (body instanceof Uint8Array) {
    const text = new TextDecoder().decode(body);
    return type?.includes("urlencoded")
      ? show(Object.fromEntries(new URLSearchParams(text)))
      : show(text);
  }
  if (!(body instanceof FormData)) return "";
  const parts = [...body].map(async ([name, value]) =>
    typeof value === "string"
      ? `${name} ${show(value)}`
      : `${name} ${value.type} ${summary(new Uint8Array(await value.arrayBuffer()))}`,
  );
  return (await Promise.all(parts)).join("\n");
};

const callElsewhere = async (input: string | URL, init: RequestInit = {}) => {
  const url = new URL(input);
  const answer = answerFrom(url);
  const headers = new Headers(init.headers);
  const auth = headers.get("authorization");
  const what = [
    init.method ?? "GET",
    url,
    auth && `(${auth})`,
    !answer && "UNEXPECTED",
  ];
  world.calls.push({
    what: what.filter(Boolean).join(" "),
    detail: await describeBody(init.body, headers.get("content-type")),
  });
  if (!answer) throw new Error(`Unexpected call to ${url.href}`);
  return answer;
};

const limiter = (name: string) => ({
  limit: async ({ key }: { readonly key: string }) => {
    note(`rate limit ${name} for ${key}`);
    return { success: !world.isRateLimited };
  },
});

const discordKeys = generateKeyPairSync("ed25519");

/** The headers Discord sends along with a command. */
export const signLikeDiscord = (body: string) => {
  const seconds = Math.floor(NOW.getTime() / 1000);
  return {
    "x-signature-timestamp": String(seconds),
    "x-signature-ed25519": sign(
      null,
      Buffer.from(`${seconds}${body}`),
      discordKeys.privateKey,
    ).toString("hex"),
  };
};

const PATREON_WEBHOOK_SECRET = "webhook-secret";

/** Signed like Patreon signs them. */
export const patreonNews = (
  event: string,
  userId: string,
  tiers: ReadonlyArray<string>,
) => {
  const body = JSON.stringify({ data: patreonMember(userId, tiers) });
  return {
    method: "POST",
    path: "/patreon/webhook",
    headers: {
      "x-patreon-event": event,
      "x-patreon-signature": createHmac("md5", PATREON_WEBHOOK_SECRET)
        .update(body)
        .digest("hex"),
    },
    body,
  };
};

/** Only what our code uses of it. */
export const envOf = (
  databaseUrl: string,
  changes: Readonly<Record<string, string>> = {},
) =>
  ({
    DISCORD_APPLICATION_ID: "test-bot",
    DISCORD_PUBLIC_KEY: discordKeys.publicKey
      .export({ format: "der", type: "spki" })
      .subarray(-32)
      .toString("hex"),
    DISCORD_TOKEN: "discord-token",
    HYPERDRIVE: { connectionString: databaseUrl },
    KV,
    BUCKET,
    SEARCH_RATE_LIMIT: limiter("search"),
    CLAN_SEARCH_RATE_LIMIT: limiter("clanSearch"),
    CUSTOMIZE_RATE_LIMIT: limiter("customize"),
    PLUGIN_RATE_LIMIT: limiter("plugin"),
    HISCORES_RATE_LIMIT: limiter("hiscores"),
    FAKE_PROFILE_NEWS_RATE_LIMIT: limiter("fake profile news"),
    V1_RATE_LIMIT: limiter("v1"),
    V1_RATE_LIMIT_KEYED: limiter("v1 keyed"),
    V1_RATE_LIMIT_PARTNER: limiter("v1 partner"),
    CLOUDFLARE_ZONE_ID: "zone",
    CLOUDFLARE_API_TOKEN: "cloudflare-token",
    CLAN_REVIEW_WEBHOOK_URL: "https://discord.com/api/webhooks/owner",
    PATREON_CLIENT_ID: "client",
    PATREON_CLIENT_SECRET: "client-secret",
    PATREON_WEBHOOK_SECRET,
    PATREON_CAMPAIGN_ID: "campaign",
    PATREON_SUPPORTER_TIER_ID: "supporter-tier",
    PATREON_CLAN_TIER_ID: "clan-tier",
    ...changes,
  }) as unknown as Env;

export const standIn = () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.stubGlobal("fetch", callElsewhere);
  vi.stubGlobal("caches", {
    open: async (name: string) => ({
      match: async (url: string) => world.edge.get(`${name} ${url}`)?.clone(),
      put: async (url: string, response: Response) => {
        note(`edge cache put ${name}`);
        world.edge.set(`${name} ${url}`, response);
      },
    }),
  });
  vi.spyOn(crypto, "randomUUID").mockImplementation(() =>
    uuid(900 + ++world.ids),
  );
  vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
    if (array instanceof Uint8Array) array.fill(++world.ids);
    return array;
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
};
