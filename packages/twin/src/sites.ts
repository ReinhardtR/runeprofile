import { Array, type Duration, Effect, Option, Ref, Schema } from "effect";
import { createHash } from "node:crypto";

/**
 * Everything outside our own code that an API talks to. Nothing goes to the
 * real internet: a call without a stand-in fails, and so does the comparison.
 */
const HOSTS = {
  "discord.com": "discord",
  "services.runescape.com": "hiscores",
  "secure.runescape.com": "hiscores",
  "api.wiseoldman.net": "wiseOldMan",
  "www.patreon.com": "patreon",
  "api.cloudflare.com": "cloudflare",
  "cdn.runeprofile.com": "icons",
} as const;
export type Site = (typeof HOSTS)[keyof typeof HOSTS];

/** Part of a form. A file is its hash, as text would say nothing. */
export interface Part {
  readonly name: string;
  readonly type: string;
  readonly value: unknown;
}

export interface Call {
  readonly method: string;
  readonly url: string;
  readonly headers: { readonly [name: string]: string };
  readonly body: unknown;
  /** What our stand-in answered. Null when it isn't one we expect. */
  readonly status: number | null;
}

export interface Reply {
  readonly status?: number;
  readonly headers?: { readonly [name: string]: string };
  /** Text, bytes, or something to send as JSON. */
  readonly body?: unknown;
  /** How long the site takes. */
  readonly after?: Duration.Input;
}

interface Question extends Omit<Call, "status"> {
  readonly path: string;
  readonly query: URLSearchParams;
  /** How often this address was asked something, this time included. */
  readonly times: number;
}
/** What a site answers. It has to be the same for both sides. */
export type StandIn = (question: Question) => Reply;
export type StandIns = { readonly [site in Site]: StandIn };

export const PATREON = {
  campaign: "14724665",
  supporterTier: "30399865",
  clanTier: "30399869",
};

/** Whose Patreon it is in the scenarios. */
export const PATRON_ID = "twin-patron";

/** A patron like Patreon describes one. */
export const patron = (userId: string, tiers: ReadonlyArray<string>) => ({
  type: "member",
  id: `member-${userId}`,
  attributes: { full_name: "Pat Reon", patron_status: "active_patron" },
  relationships: {
    currently_entitled_tiers: { data: tiers.map((id) => ({ id })) },
    user: { data: { id: userId } },
  },
});

/** One grey pixel. */
const ICON = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNsaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg==",
  "base64",
);

const NOT_FOUND: Reply = { status: 404, body: "" };

/** What the sites answer when nothing is wrong. */
export const DEFAULTS: StandIns = {
  discord: () => ({ body: { id: "1" } }),
  hiscores: () => NOT_FOUND,
  wiseOldMan: () => ({ body: [] }),
  cloudflare: () => ({ body: { success: true } }),
  icons: () => ({ headers: { "content-type": "image/png" }, body: ICON }),
  patreon: ({ path }) => {
    if (path.endsWith("/token")) {
      return {
        body: { access_token: "access", refresh_token: "refresh" },
      };
    }
    if (path.endsWith("/members")) {
      return { body: { data: [], meta: { pagination: { total: 0 } } } };
    }
    if (path.includes("/campaigns/")) {
      const tiers = [PATREON.supporterTier, PATREON.clanTier];
      return {
        body: {
          data: {
            id: PATREON.campaign,
            relationships: { tiers: { data: tiers.map((id) => ({ id })) } },
          },
        },
      };
    }
    return NOT_FOUND;
  },
};

/** The runtime adds these. */
const IGNORED = [/^cf-/, /^mf-/, /^x-forwarded-/];
const IGNORED_NAMES = new Set([
  "accept",
  "accept-encoding",
  "connection",
  "content-length",
  "host",
  "transfer-encoding",
]);

export const hashOf = (bytes: Uint8Array) =>
  `${bytes.byteLength} bytes ${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}`;

const decodeJson = Schema.decodeOption(Schema.fromJsonString(Schema.Unknown));

/** JSON as what it says, and other text as it is. */
export const parseText = (text: string): unknown =>
  /^\s*[[{]/.test(text) ? Option.getOrElse(decodeJson(text), () => text) : text;

interface Incoming {
  readonly method: string;
  readonly url: string;
  readonly headers: Iterable<[string, string]>;
  readonly arrayBuffer: () => Promise<ArrayBuffer>;
}

const readForm = Effect.fnUntraced(function* (body: ArrayBuffer, type: string) {
  const form = yield* Effect.promise(() =>
    new Response(body, { headers: { "content-type": type } }).formData(),
  );
  return yield* Effect.forEach([...form], ([name, value]) =>
    typeof value === "string"
      ? Effect.succeed<Part>({ name, type: "text", value: parseText(value) })
      : Effect.map(
          Effect.promise(() => value.arrayBuffer()),
          (bytes): Part => ({
            name,
            type: `${value.type} ${value.name}`,
            value: hashOf(new Uint8Array(bytes)),
          }),
        ),
  );
});

const describe = Effect.fnUntraced(function* (request: Incoming) {
  const all = Object.fromEntries(request.headers);
  const headers = Object.fromEntries(
    Object.entries(all).filter(
      ([name]) =>
        !IGNORED_NAMES.has(name) && !IGNORED.some((part) => part.test(name)),
    ),
  );
  const bytes = yield* Effect.promise(() => request.arrayBuffer());
  const type = headers["content-type"] ?? "";
  const isForm = type.startsWith("multipart/form-data");
  // Its border is another one each time.
  if (isForm) headers["content-type"] = "multipart/form-data";
  return {
    method: request.method,
    url: request.url,
    headers,
    body: isForm
      ? yield* readForm(bytes, type)
      : parseText(new TextDecoder().decode(bytes)),
  };
});

const isKnown = (host: string): host is keyof typeof HOSTS => host in HOSTS;

/** The sites as one side sees them. */
export const make = Effect.gen(function* () {
  const standIns = yield* Ref.make<StandIns>(DEFAULTS);
  const calls = yield* Ref.make<ReadonlyArray<Call>>([]);
  const times = yield* Ref.make<{ readonly [address: string]: number }>({});

  const ask = Effect.fnUntraced(function* (request: Incoming) {
    const call = yield* describe(request);
    const url = new URL(call.url);
    const site = isKnown(url.hostname) ? HOSTS[url.hostname] : undefined;
    if (site === undefined) {
      yield* Ref.update(calls, Array.append({ ...call, status: null }));
      return { status: 599, headers: {}, body: "No stand-in for this site" };
    }
    const address = url.hostname + url.pathname;
    const counted = yield* Ref.updateAndGet(times, (all) => ({
      ...all,
      [address]: (all[address] ?? 0) + 1,
    }));
    const reply = (yield* Ref.get(standIns))[site]({
      ...call,
      path: url.pathname,
      query: url.searchParams,
      times: counted[address] ?? 0,
    });
    const status = reply.status ?? 200;
    yield* Ref.update(calls, Array.append({ ...call, status }));
    if (reply.after !== undefined) yield* Effect.sleep(reply.after);
    const { body = {}, headers } = reply;
    return body instanceof Uint8Array
      ? { status, headers: { ...headers }, body: new Uint8Array(body) }
      : typeof body === "string"
        ? {
            status,
            headers: { "content-type": "text/plain", ...headers },
            body,
          }
        : {
            status,
            headers: { "content-type": "application/json", ...headers },
            body: JSON.stringify(body),
          };
  });

  return {
    ask,
    /** Other answers from now on. The other sites go on as before. */
    change: (changed: Partial<StandIns>) =>
      Effect.andThen(
        Ref.update(standIns, (known) => ({ ...known, ...changed })),
        Ref.set(times, {}),
      ),
    /** All calls since the last time this was asked. */
    calls: Ref.getAndSet(calls, []),
  };
});
export type Sites = Effect.Success<typeof make>;
