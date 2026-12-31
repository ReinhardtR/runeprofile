import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { TestClock, TestConsole } from "effect/testing";
import { createHmac } from "node:crypto";
import { vi } from "vitest";

import { Kv } from "../platform/kv.ts";
import { memoryKv } from "../testing/request.ts";
import { tagOf } from "../testing/tag-of.ts";
import {
  TIER,
  TestLayer,
  World,
  patreonMember as member,
} from "../testing/world.ts";
import { Patreon } from "./patreon.ts";

const inWorld = Effect.provide(TestLayer);

const REDIRECT = { redirectUri: "https://runeprofile.com/customize" };
const LOGIN = { ...REDIRECT, code: "code" };
const TOKEN_KEY = "patreon:creator-refresh-token";

describe("who logs in", () => {
  it.effect.each([
    [[TIER.supporter], "supporter"],
    [[TIER.supporter, TIER.clan], "clan"],
    // A free member, or of someone else.
    [["999"], null],
    [[], null],
  ] as const)("with tiers %s supports us as %s", ([tiers, tier]) =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      const world = yield* World;
      world.patreon.patron = { userId: "u1", tiers };
      assert.deepStrictEqual(yield* patreon.exchangeCode(LOGIN), {
        userId: "u1",
        tier,
      });
      assert.deepStrictEqual(
        world.patreon.asked.map(({ path }) => path),
        ["/api/oauth2/token", "/api/oauth2/v2/identity"],
      );
      assert.deepStrictEqual(
        Object.fromEntries(new URLSearchParams(world.patreon.asked[0]?.body)),
        {
          grant_type: "authorization_code",
          code: "code",
          redirect_uri: "https://runeprofile.com/customize",
          client_id: "client",
          client_secret: "client-secret",
        },
      );
    }).pipe(inWorld),
  );

  it.effect("isn't known when Patreon leaves out what they pay for", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.patreon.patron = { userId: "u1", tiers: [], isCutShort: true };
      const patreon = yield* Patreon;
      assert.strictEqual(
        yield* tagOf(patreon.exchangeCode(LOGIN)),
        "PatreonError",
      );
    }).pipe(inWorld),
  );

  it.effect("isn't known while Patreon is down", () =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      assert.strictEqual(
        yield* tagOf(patreon.exchangeCode(LOGIN)),
        "PatreonError",
      );
    }).pipe(inWorld),
  );
});

describe("events", () => {
  const body = "{}";
  const sign = (secret: string, text = body) =>
    createHmac("md5", secret).update(text).digest("hex");

  it.effect.each([
    ["ours", sign("webhook-secret"), true],
    ["of someone else", sign("wrong"), false],
    ["of another text", sign("webhook-secret", "{ }"), false],
    ["missing", "", false],
    ["cut off", sign("webhook-secret").slice(0, 30), false],
    ["not a signature", "zz".repeat(16), false],
  ] as const)("with a signature that is %s", ([, signature, isSigned]) =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      assert.strictEqual(yield* patreon.isSigned(body, signature), isSigned);
    }).pipe(inWorld),
  );

  const read = Effect.fnUntraced(function* (type: string, data: object) {
    const patreon = yield* Patreon;
    return yield* patreon.readEvent(type, JSON.stringify({ data }));
  });

  it.effect("says who it is about, and what they pay for", () =>
    Effect.gen(function* () {
      const memberSince = "2026-12-01T10:00:00.000+00:00";
      const paying = member("u1", [TIER.clan], {
        full_name: "Example",
        pledge_relationship_start: memberSince,
      });
      const event = {
        userId: "u1",
        tier: "clan",
        name: "Example",
        memberSince,
      } as const;
      assert.deepStrictEqual(yield* read("members:pledge:create", paying), {
        ...event,
        isNew: true,
      });
      for (const type of ["members:create", "members:pledge:delete"]) {
        assert.deepStrictEqual(yield* read(type, paying), {
          ...event,
          isNew: false,
        });
      }
      // Gone, whatever it still says that they have.
      assert.deepStrictEqual(yield* read("members:delete", paying), {
        ...event,
        tier: null,
        isNew: false,
      });
    }).pipe(inWorld),
  );

  it.effect("about something else, or a deleted account, is nothing", () =>
    Effect.gen(function* () {
      assert.isNull(yield* read("posts:publish", { id: "1" }));
      assert.isNull(yield* read("members:update", member(null, [])));
    }).pipe(inWorld),
  );
});

describe("the list of members", () => {
  const readAll = Effect.flatMap(Patreon, ({ allPatrons }) => allPatrons);
  const tokensOf = ({ patreon }: World["Service"]) =>
    patreon.asked.flatMap(
      ({ body }) => new URLSearchParams(body).get("refresh_token") ?? [],
    );

  it.effect("has everyone on every page, with the latest token", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.patreon.pages = [
        [member("u1", [TIER.supporter]), member(null, [TIER.supporter])],
        [member("u2", [TIER.clan]), member("u3", [])],
      ];
      assert.deepStrictEqual(
        [...(yield* readAll)],
        [
          ["u1", "supporter"],
          ["u2", "clan"],
          ["u3", null],
        ],
      );
      yield* readAll;
      assert.deepStrictEqual(tokensOf(world), [
        "first-refresh",
        "next-refresh",
      ]);
      // As the old API saved it, as both use it for a while.
      assert.strictEqual(world.kv.get(TOKEN_KEY), "next-refresh");
    }).pipe(inWorld),
  );

  it.effect("only needs a new secret when the saved token is refused", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.kv.set(TOKEN_KEY, "dead");
      world.patreon.refused = ["dead"];
      yield* readAll;
      assert.deepStrictEqual(tokensOf(world), ["dead", "first-refresh"]);
      assert.strictEqual(world.kv.get(TOKEN_KEY), "next-refresh");
    }).pipe(inWorld),
  );

  it.effect("doesn't lose the next token when KV fails for a moment", () => {
    const { namespace, saved } = memoryKv();
    vi.spyOn(namespace, "put")
      .mockRejectedValueOnce(new Error("KV is down"))
      .mockRejectedValueOnce(new Error("KV is down"));
    const answers = Effect.sync(() =>
      Response.json({ access_token: "access", refresh_token: "next-refresh" }),
    );
    return Effect.gen(function* () {
      // Patreon has nothing else to say here.
      assert.strictEqual(yield* tagOf(readAll), "PatreonError");
      assert.strictEqual(saved.get(TOKEN_KEY), "next-refresh");
    }).pipe(
      Effect.provide(
        patreonThat({
          answers,
          kv: namespace,
          settings: {
            PATREON_CLIENT_ID: "client",
            PATREON_CLIENT_SECRET: "secret",
            PATREON_CAMPAIGN_ID: "77",
            PATREON_CREATOR_REFRESH_TOKEN: "first-refresh",
          },
        }),
      ),
    );
  });

  it.effect.each([
    ["fails halfway", { pages: [[member("u1", [])], null] }],
    ["leaves someone out", { total: 40 }],
    ["doesn't say how many there are", { total: undefined }],
    [
      "has someone twice, and so misses someone else",
      { pages: [[member("u1", [])], [member("u1", [])]] },
    ],
    ["has other tiers than ours", { tiers: ["3", "7"] }],
    ["refuses every token", { refused: ["first-refresh"] }],
  ] as const)("is nothing when Patreon %s", ([, changes]) =>
    Effect.gen(function* () {
      const world = yield* World;
      Object.assign(world.patreon, changes);
      assert.strictEqual(yield* tagOf(readAll), "PatreonError");
    }).pipe(inWorld),
  );
});

describe("Patreon", () => {
  it.effect("gets 10 seconds to answer", () =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      const waiting = yield* Effect.forkChild(
        tagOf(patreon.exchangeCode(LOGIN)),
      );
      yield* TestClock.adjust("10 seconds");
      assert.strictEqual(yield* Fiber.join(waiting), "PatreonError");
    }).pipe(Effect.provide(patreonThat({ answers: Effect.never }))),
  );

  it.effect("can't send us more than we can keep", () => {
    let sent = 0;
    const endless = new ReadableStream({
      pull: (controller) => {
        sent++;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    return Effect.gen(function* () {
      const patreon = yield* Patreon;
      assert.strictEqual(
        yield* tagOf(patreon.exchangeCode(LOGIN)),
        "PatreonError",
      );
      assert.isBelow(sent, 10);
    }).pipe(
      Effect.provide(
        patreonThat({ answers: Effect.succeed(new Response(endless)) }),
      ),
    );
  });

  it.effect("doesn't get anyone's tokens in our logs", () =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      yield* tagOf(patreon.exchangeCode({ ...LOGIN, code: "secret-code" }));
      const logged = JSON.stringify(yield* TestConsole.logLines);
      assert.include(logged, "Asking Patreon failed");
      assert.notInclude(logged, "secret");
    }).pipe(
      Effect.provide(
        patreonThat({
          answers: Effect.sync(() =>
            Response.json({ access_token: ["secret-token"] }),
          ),
        }),
      ),
    ),
  );

  it.effect("isn't asked anything while it isn't set up", () =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      assert.isFalse(patreon.isSetUp);
      const errors = yield* Effect.all([
        tagOf(patreon.loginUrl({ ...REDIRECT, state: "state" })),
        tagOf(patreon.exchangeCode(LOGIN)),
        tagOf(patreon.isSigned("{}", "")),
        tagOf(patreon.allPatrons),
      ]);
      assert.deepStrictEqual(new Set(errors), new Set(["PatreonError"]));
    }).pipe(
      Effect.provide(patreonThat({ settings: { PATREON_CLIENT_ID: "" } })),
    ),
  );

  it.effect("needs the ids of both tiers, or a member would have none", () =>
    Effect.gen(function* () {
      const patreon = yield* Patreon;
      const data = member("u1", [TIER.supporter]);
      const refused = patreon.readEvent(
        "members:update",
        JSON.stringify({ data }),
      );
      assert.strictEqual(yield* tagOf(refused), "PatreonError");
    }).pipe(
      Effect.provide(patreonThat({ settings: { PATREON_CLAN_TIER_ID: "6" } })),
    ),
  );
});

/** One that isn't what it should be. */
function patreonThat({
  answers = Effect.never,
  kv = memoryKv().namespace,
  settings = { PATREON_CLIENT_ID: "client", PATREON_CLIENT_SECRET: "secret" },
}: {
  readonly answers?: Effect.Effect<Response>;
  readonly kv?: KVNamespace;
  readonly settings?: Readonly<Record<string, string>>;
}) {
  const http = HttpClient.make((request) =>
    Effect.map(answers, (answer) =>
      HttpClientResponse.fromWeb(request, answer),
    ),
  );
  return Patreon.layer.pipe(
    Layer.provide([
      Layer.succeed(HttpClient.HttpClient, http),
      Kv.layer(kv),
      ConfigProvider.layer(ConfigProvider.fromUnknown(settings)),
    ]),
  );
}
