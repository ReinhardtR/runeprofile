import { vi } from "vitest";

import { show, summary } from "./describe.ts";
import { BANNER, LOGO, NOW, sha, uuid } from "./seed.ts";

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

const MODEL = file("glTF of Alice", "model/gltf-binary");
const PET_MODEL = file("glTF of her pet", "model/gltf-binary");

const etagOf = (bytes: Uint8Array) => `"${sha(bytes).slice(0, 12)}"`;
export const MODEL_ETAG = etagOf(MODEL.bytes);

const newWorld = () => ({
  kv: new Map<string, string>(),
  bucket: new Map([
    ["alice", MODEL],
    ["alice-pet", PET_MODEL],
    [`clan-images/${LOGO}`, file("logo", "image/png")],
    [`clan-images/${BANNER}`, file("banner", "image/jpeg")],
  ]),
  edge: new Map<string, Response>(),
  isRateLimited: false,
  ids: 0,
  log: new Array<Note>(),
});

let world = newWorld();
export const startOver = () => {
  world = newWorld();
};
export const hitRateLimit = () => {
  world.isRateLimited = true;
};

/** Which things happened since the last time. */
export const takeNotes = () => describeNotes(world.log.splice(0));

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
  get: async (key: string, options?: { readonly onlyIf?: Headers }) => {
    const file = world.bucket.get(key);
    if (!file) return null;
    const httpEtag = etagOf(file.bytes);
    const meta = { httpEtag, httpMetadata: { contentType: file.type } };
    return options?.onlyIf?.get("if-none-match") === httpEtag
      ? meta
      : { ...meta, body: new Response(file.bytes).body };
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
};

const limiter = (name: string) => ({
  limit: async ({ key }: { readonly key: string }) => {
    note(`rate limit ${name} for ${key}`);
    return { success: !world.isRateLimited };
  },
});

const HISCORES = {
  skills: [{ id: 1, name: "Attack", rank: 9, level: 73, xp: 1_000_000 }],
  activities: [{ id: 1, name: "Zulrah", rank: 9, score: 510 }],
};

const answerFrom = ({ hostname, searchParams }: URL) => {
  if (!hostname.endsWith("runescape.com")) return null;
  const player = searchParams.get("player");
  if (player === "Nobody") return new Response("", { status: 404 });
  if (player === "Broken") return new Response("", { status: 503 });
  return Response.json(HISCORES);
};

const callElsewhere = async (url: URL, { method }: RequestInit) => {
  note(`${method} ${url.href}`);
  const answer = answerFrom(url);
  if (!answer) throw new Error(`Unexpected call to ${url.href}`);
  return answer;
};

/** Only what our code uses of it. */
export const envOf = (databaseUrl: string) =>
  ({
    HYPERDRIVE: { connectionString: databaseUrl },
    KV,
    BUCKET,
    SEARCH_RATE_LIMIT: limiter("search"),
    V1_RATE_LIMIT: limiter("v1"),
    V1_RATE_LIMIT_KEYED: limiter("v1 keyed"),
    V1_RATE_LIMIT_PARTNER: limiter("v1 partner"),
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
  vi.spyOn(console, "log").mockImplementation(() => {});
};
