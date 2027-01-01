import { assert, describe, it } from "@effect/vitest";
import { Context, Effect, Layer, Redacted } from "effect";
import { SqlClient } from "effect/sql";

import { Database } from "@runeprofile/database";
import { Postgres, insert } from "@runeprofile/database/testing";

import { type Init, startApi } from "../recordings/testing/whole-api.ts";
import { patreonNews } from "../recordings/testing/world.ts";
import { listOf } from "../testing/clan-lists.ts";
import { png } from "../testing/images.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";

interface Answer {
  readonly status: number;
  readonly headers: Headers;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: any;
}

class Api extends Context.Service<
  Api,
  {
    readonly send: (
      path: string,
      init?: RequestInit<IncomingRequestCfProperties>,
    ) => Effect.Effect<Answer>;
  }
>()("runeprofile/testing/Api") {
  static readonly layer = Layer.unwrap(
    Effect.map(Postgres.url, (url) => {
      const ask = startApi(url);
      const send = Effect.fnUntraced(function* (path: string, init?: Init) {
        const { text, ...answer } = yield* Effect.promise(() =>
          ask(path, init),
        );
        return { ...answer, body: text === "" ? null : JSON.parse(text) };
      });
      return Layer.merge(
        Layer.succeed(Api, { send }),
        Database.layer(Redacted.make(url)),
      );
    }),
  );
}

/** Keeps the cookies that it gets. */
const newBrowser = Api.useSync((api) => {
  const cookies = new Map<string, string>();
  const ask = Effect.fnUntraced(function* (
    path: string,
    { headers, ...init }: RequestInit<IncomingRequestCfProperties> = {},
  ) {
    const answer = yield* api.send(path, {
      ...init,
      headers: {
        ...Object.fromEntries(new Headers(headers)),
        cookie: [...cookies].map((pair) => pair.join("=")).join("; "),
      },
    });
    for (const line of answer.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (value) cookies.set(name, value);
      else cookies.delete(name);
    }
    return answer;
  });
  return {
    cookies,
    get: (path: string) => ask(path),
    post: (path: string, body: unknown = {}, headers = {}) =>
      ask(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    postForm: (path: string, fields: Record<string, string | File>) => {
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      return ask(path, { method: "POST", body });
    },
  };
});
type Browser = Effect.Success<typeof newBrowser>;

const linkOf = Effect.fnUntraced(function* (name: string) {
  const browser = yield* newBrowser;
  const { body } = yield* browser.post("/customize/link", {
    id: accountIdOf(name),
  });
  return new URL(body.url).hash.slice(1);
});

const logIn = Effect.fnUntraced(function* (name: string, into?: Browser) {
  const browser = into ?? (yield* newBrowser);
  const token = yield* linkOf(name);
  const { status } = yield* browser.post("/customize/session", { token });
  assert.strictEqual(status, 200);
  return browser;
});

const startPatreonLogin = Effect.fnUntraced(function* (
  browser: Browser,
  username: string,
) {
  const { body } = yield* browser.post("/customize/patreon/start", {
    username,
  });
  return new URL(body.url).searchParams.get("state");
});
const finishPatreonLogin = (browser: Browser, state: string | null) =>
  browser.post("/customize/patreon/finish", { code: "code", state });

/** Everyone is the same person on Patreon, with the clan tier. */
const connect = Effect.fnUntraced(function* (browser: Browser, name: string) {
  return yield* finishPatreonLogin(
    browser,
    yield* startPatreonLogin(browser, name),
  );
});

const patreons = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* sql<{ readonly username: string }>`
    select username from supporters join accounts on id = account_id
    where patreon_user_id is not null order by username
  `;
  return rows.map(({ username }) => username);
});

const codeOf = ({ status, body }: Answer) => [status, body.code];

const assertLoggedOut = Effect.fnUntraced(function* (browser: Browser) {
  const { status, body } = yield* browser.get("/customize/session");
  assert.deepStrictEqual([status, body], [200, null]);
});

const withPlayers = <A, E, R>(test: Effect.Effect<A, E, R>) =>
  Effect.forEach(["Alice", "Bob", "Carol"], (name) =>
    insertMember(name, { clanRank: 126, clanName: `Clan of ${name}` }),
  ).pipe(Effect.andThen(test), Effect.provide(Api.layer));

describe("the login", () => {
  it.live("is in a cookie that scripts and other sites can't use", () =>
    Effect.gen(function* () {
      const browser = yield* newBrowser;
      const token = yield* linkOf("Alice");
      const { headers } = yield* browser.post("/customize/session", { token });
      const [cookie, ...others] = headers.getSetCookie();
      assert.lengthOf(others, 0);
      assert.match(
        cookie ?? "",
        /^__Host-session=[\da-f]{64}; Max-Age=604800; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
      );
      assert.notInclude(cookie, token);
      assert.strictEqual(headers.get("cache-control"), "no-store");
    }).pipe(withPlayers),
  );

  it.live("is over everywhere after logging out", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      const copy = yield* newBrowser;
      for (const [name, value] of browser.cookies)
        copy.cookies.set(name, value);
      yield* browser.post("/customize/logout");
      assert.strictEqual(browser.cookies.size, 0);
      yield* assertLoggedOut(copy);
    }).pipe(withPlayers),
  );

  it.live("is for one profile, also in a tab that shows another one", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      yield* logIn("Bob", browser);
      yield* connect(browser, "Bob");
      const username = "Alice";
      const answers = [
        yield* browser.post("/customize/patreon/start", { username }),
        yield* browser.post("/customize/patreon/disconnect", { username }),
        yield* browser.post("/customize/patreon/replace", {
          username,
          replace: "Bob",
        }),
        yield* browser.post("/customize/look", { username, look: {} }),
        yield* browser.postForm("/customize/clan", { username, links: "{}" }),
      ];
      for (const answer of answers) {
        assert.deepStrictEqual(codeOf(answer), [409, "OtherProfile"]);
      }
      assert.deepStrictEqual(yield* patreons, ["Bob"]);
    }).pipe(withPlayers),
  );

  it.live("is needed for everything", () =>
    Effect.gen(function* () {
      const browser = yield* newBrowser;
      const username = "Alice";
      for (const session of ["", "a".repeat(64), "'"]) {
        browser.cookies.set("__Host-session", session);
        yield* assertLoggedOut(browser);
        const answers = [
          yield* browser.get("/customize/clan"),
          yield* browser.post("/customize/look", { username, look: {} }),
          yield* browser.post("/customize/patreon/start", { username }),
          yield* browser.post("/customize/patreon/finish", {
            code: "c",
            state: "s",
          }),
          yield* browser.post("/customize/patreon/replace", {
            username,
            replace: "B",
          }),
          yield* browser.post("/customize/patreon/disconnect", { username }),
          yield* browser.postForm("/customize/clan", { username, links: "{}" }),
        ];
        for (const answer of answers) {
          assert.deepStrictEqual(codeOf(answer), [401, "NotLoggedIn"]);
        }
      }
    }).pipe(withPlayers),
  );
});

describe("connecting Patreon", () => {
  it.live("needs an answer that this browser asked for, and once", () =>
    Effect.gen(function* () {
      const attacker = yield* logIn("Bob");
      const state = yield* startPatreonLogin(attacker, "Bob");
      const victim = yield* logIn("Alice");
      const refused = [400, "PatreonStateMismatch"];
      assert.deepStrictEqual(
        codeOf(yield* finishPatreonLogin(victim, state)),
        refused,
      );
      yield* startPatreonLogin(victim, "Alice");
      assert.deepStrictEqual(
        codeOf(yield* finishPatreonLogin(victim, state)),
        refused,
      );
      assert.deepStrictEqual(
        codeOf(yield* finishPatreonLogin(victim, "")),
        refused,
      );
      assert.deepStrictEqual(yield* patreons, []);

      assert.strictEqual(
        (yield* finishPatreonLogin(attacker, state)).status,
        200,
      );
      assert.deepStrictEqual(
        codeOf(yield* finishPatreonLogin(attacker, state)),
        refused,
      );
      assert.deepStrictEqual(yield* patreons, ["Bob"]);
    }).pipe(withPlayers),
  );

  it.live("stops when they log in to another profile halfway", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      const state = yield* startPatreonLogin(browser, "Alice");
      yield* logIn("Bob", browser);
      const answer = yield* finishPatreonLogin(browser, state);
      assert.deepStrictEqual(codeOf(answer), [400, "PatreonStateMismatch"]);
    }).pipe(withPlayers),
  );

  it.live("lets only this login choose which profile it leaves", () =>
    Effect.gen(function* () {
      const replace = (browser: Browser, username: string) =>
        browser.post("/customize/patreon/replace", {
          username,
          replace: "Alice",
        });
      const refused = [400, "PatreonStateMismatch"];
      yield* connect(yield* logIn("Alice"), "Alice");
      yield* connect(yield* logIn("Bob"), "Bob");
      const carol = yield* logIn("Carol");
      const { body } = yield* connect(carol, "Carol");
      assert.deepStrictEqual(body.replaceOneOf, ["Alice", "Bob"]);
      assert.notInclude(JSON.stringify(body), accountIdOf("Carol"));

      // The same player, who logged in once more somewhere else.
      const other = yield* logIn("Carol");
      assert.deepStrictEqual(codeOf(yield* replace(other, "Carol")), refused);
      const replaceToken = "__Host-patreon-choice";
      other.cookies.set(replaceToken, carol.cookies.get(replaceToken) ?? "");
      assert.deepStrictEqual(codeOf(yield* replace(other, "Carol")), refused);
      assert.deepStrictEqual(yield* patreons, ["Alice", "Bob"]);

      const { body: done } = yield* replace(carol, "Carol");
      assert.isNull(done.replaceOneOf);
      assert.deepStrictEqual(yield* patreons, ["Bob", "Carol"]);
      // The token is spent.
      assert.deepStrictEqual(codeOf(yield* replace(carol, "Carol")), refused);
    }).pipe(withPlayers),
  );

  it.live("only comes back to our own sites", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      for (const [origin, site] of [
        ["https://runeprofile.com", "https://runeprofile.com"],
        ["http://localhost:3002", "http://localhost:3002"],
        ["https://evil.example", "https://runeprofile.com"],
      ] as const) {
        const { body } = yield* browser.post(
          "/customize/patreon/start",
          { username: "Alice" },
          { origin },
        );
        assert.strictEqual(
          new URL(body.url).searchParams.get("redirect_uri"),
          `${site}/customize`,
        );
      }
    }).pipe(withPlayers),
  );
});

describe("events from Patreon", () => {
  const { path, ...pledge } = patreonNews("members:pledge:create", "patron-1", [
    "clan-tier",
  ]);

  it.live("may come twice, but only from Patreon", () =>
    Effect.gen(function* () {
      const api = yield* Api;
      yield* insert("supporters", {
        accountId: accountIdOf("Alice"),
        patreonUserId: "patron-1",
      });
      for (const headers of [
        { "x-patreon-event": "members:pledge:create" },
        { ...pledge.headers, "x-patreon-signature": "0".repeat(32) },
      ]) {
        const answer = yield* api.send(path, { ...pledge, headers });
        assert.deepStrictEqual(codeOf(answer), [401, "InvalidSignature"]);
      }
      const sql = yield* SqlClient.SqlClient;
      const tiers = sql`select patreon_tier as tier from supporters`;
      assert.deepStrictEqual(yield* tiers, [{ tier: null }]);

      const twice = [
        yield* api.send(path, pledge),
        yield* api.send(path, pledge),
      ];
      for (const { status, body } of twice) {
        assert.deepStrictEqual([status, body], [200, { message: "Received" }]);
      }
      assert.deepStrictEqual(yield* tiers, [{ tier: "clan" }]);
    }).pipe(withPlayers),
  );

  it.live("is never more than 128 KB", () =>
    Effect.gen(function* () {
      const api = yield* Api;
      const statusOf = (size: number) =>
        Effect.map(
          api.send(path, { ...pledge, body: "a".repeat(size) }),
          ({ status }) => status,
        );
      assert.strictEqual(yield* statusOf(128 * 1024), 401);
      assert.strictEqual(yield* statusOf(128 * 1024 + 1), 413);
    }).pipe(withPlayers),
  );
});

describe("the page of a clan", () => {
  const withSupport = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    insert("supporters", {
      accountId: accountIdOf("Alice"),
      patreonUserId: "u1",
      patreonTier: "clan",
    }).pipe(
      Effect.andThen(insertClan("Alice", "Clan of Alice")),
      Effect.andThen(test),
      withPlayers,
    );

  const save = (browser: Browser, fields: Record<string, string | File>) =>
    browser.postForm("/customize/clan", {
      username: "Alice",
      links: "{}",
      ...fields,
    });

  it.live("is saved from a form, and never says whose it is", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      const { status, body } = yield* save(browser, {
        logo: new File([png().bytes], "logo.png"),
        banner: "",
        links: '{"discord":"discord.gg/pax","website":" "}',
      });
      assert.strictEqual(status, 200);
      assert.deepStrictEqual(body.page.links, {
        discord: "https://discord.gg/pax",
      });
      assert.match(body.page.logo, /\.png$/);
      assert.notInclude(JSON.stringify(body), accountIdOf("Alice"));
    }).pipe(withSupport),
  );

  it.live("doesn't take links to other places, or a broken form", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      for (const fields of [
        { links: '{"discord":"evil.example"}' },
        { links: "not json" },
        { logo: "logo.png" },
        { move: "yes" },
      ]) {
        assert.strictEqual((yield* save(browser, fields)).status, 400);
      }
      const sql = yield* SqlClient.SqlClient;
      assert.deepStrictEqual(yield* sql`select from clan_looks`, []);
    }).pipe(withSupport),
  );

  it.live("doesn't take images of more than 1 MB, or endless forms", () =>
    Effect.gen(function* () {
      const browser = yield* logIn("Alice");
      const MB = 1024 * 1024;
      const file = (size: number) => new File([new Uint8Array(size)], "a.png");
      const tooBig = yield* save(browser, { logo: file(MB + 1) });
      assert.strictEqual(tooBig.status, 400);
      const both = yield* save(browser, { logo: file(MB), banner: file(MB) });
      assert.deepStrictEqual(codeOf(both), [400, "InvalidImage"]);

      const api = yield* Api;
      const statusOf = (size: number) =>
        Effect.map(
          api.send("/customize/clan", {
            method: "POST",
            headers: { "content-type": "multipart/form-data; boundary=x" },
            body: "a".repeat(size),
          }),
          ({ status }) => status,
        );
      const max = 2 * MB + 16 * 1024;
      assert.strictEqual(yield* statusOf(max), 400);
      assert.strictEqual(yield* statusOf(max + 1), 413);
    }).pipe(withSupport),
  );
});

describe("running a clan", () => {
  /** Alice owns it in the game, and Bob is a member. */
  const withOwner = <A, E, R>(test: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update accounts set clan_name = 'The Pax', clan_rank = 1`;
      yield* sql`
        update accounts set clan_rank = 126 where username = 'Alice'
      `;
      return yield* test;
    }).pipe(withPlayers);

  const IDS = ["Alice", "Bob", "Carol"].map(accountIdOf);
  const claim = (browser: Browser, username: string) =>
    browser.post("/customize/clan/claim", { username });
  const setStaff = (browser: Browser, fields: object) =>
    browser.post("/customize/clan/staff", {
      username: "Alice",
      member: "Bob",
      isStaff: true,
      ...fields,
    });

  it.live("is for who claimed it, with staff that they pick", () =>
    Effect.gen(function* () {
      const alice = yield* logIn("Alice");
      const bob = yield* logIn("Bob");
      const claimed = yield* claim(alice, "Alice");
      assert.strictEqual(claimed.status, 200);
      assert.strictEqual(claimed.body.management.claim, "pending");
      assert.strictEqual((yield* setStaff(alice, {})).status, 403);
      assert.strictEqual((yield* claim(bob, "Bob")).body.code, "NotClanOwner");

      yield* insertClan("Alice");
      const picked = yield* setStaff(alice, {});
      assert.deepStrictEqual(picked.body.management.staff, [
        { username: "Bob", isInClan: true },
      ]);
      const seen = yield* bob.get("/customize/clan");
      assert.strictEqual(seen.body.management.role, "staff");
      assert.isTrue(seen.body.clan.canEdit);
      assert.strictEqual(
        (yield* setStaff(bob, { username: "Bob", member: "Carol" })).status,
        403,
      );
      const removed = yield* setStaff(alice, { isStaff: false });
      assert.deepStrictEqual(removed.body.management.staff, []);

      for (const answer of [claimed, picked, seen, removed]) {
        for (const id of IDS) assert.notInclude(JSON.stringify(answer), id);
      }
    }).pipe(withOwner),
  );

  it.live("needs a login for the profile that the page shows", () =>
    Effect.gen(function* () {
      yield* insertClan("Alice");
      const bob = yield* logIn("Bob");
      const nobody = yield* newBrowser;
      for (const [browser, status] of [
        [bob, 409],
        [nobody, 401],
      ] as const) {
        assert.strictEqual((yield* claim(browser, "Alice")).status, status);
        assert.strictEqual((yield* setStaff(browser, {})).status, status);
      }
      const sql = yield* SqlClient.SqlClient;
      assert.isEmpty(yield* sql`select from clan_staff`);
    }).pipe(withOwner),
  );

  describe("with lists of the game", () => {
    const sendList = Effect.fnUntraced(function* (
      name: string,
      names: ReadonlyArray<string>,
      fields: object = {},
    ) {
      const plugin = yield* newBrowser;
      return yield* plugin.post("/clans/sync", {
        id: accountIdOf(name),
        ...listOf(names),
        ...fields,
      });
    });
    const decide = (
      browser: Browser,
      decision: "confirm" | "dismiss" | "undo",
      id: number,
      username = "Alice",
    ) => browser.post(`/customize/clan/syncs/${decision}`, { username, id });
    const syncsOf = (browser: Browser) => browser.get("/customize/clan/syncs");

    it.live("goes from the plugin to the website and back", () =>
      Effect.gen(function* () {
        yield* insertClan("Alice");
        const sent = yield* sendList("Alice", ["Alice", "Bob"]);
        const { url, ...counts } = sent.body;
        assert.deepStrictEqual(counts, {
          result: "waiting",
          leavers: 1,
          rankChanges: 0,
          notOnRuneProfile: 0,
        });
        const { origin, pathname, hash } = new URL(url);
        assert.strictEqual(
          origin + pathname,
          "https://runeprofile.com/customize/clan",
        );

        const alice = yield* newBrowser;
        const token = hash.slice(1);
        yield* alice.post("/customize/session", { token });
        const seen = yield* syncsOf(alice);
        const { id, leavers } = seen.body.waiting;
        assert.deepStrictEqual(leavers, [
          {
            username: "Carol",
            before: { rank: 1, icon: 1, title: "Member" },
          },
        ]);
        const confirmed = yield* decide(alice, "confirm", id);
        assert.isNull(confirmed.body.waiting);
        const [applied] = confirmed.body.history;
        assert.strictEqual(applied.status, "applied");
        const undone = yield* decide(alice, "undo", applied.id);
        assert.strictEqual(undone.body.history[0].status, "undone");
        assert.deepStrictEqual(codeOf(yield* decide(alice, "undo", id)), [
          409,
          "ClanSyncGone",
        ]);

        for (const answer of [sent, seen, confirmed, undone]) {
          for (const id of IDS) assert.notInclude(JSON.stringify(answer), id);
        }
      }).pipe(withOwner),
    );

    it.live("gives no login for one that came by itself", () =>
      Effect.gen(function* () {
        yield* insertClan("Alice");
        const sent = yield* sendList("Alice", ["Alice"], { isAutomatic: true });
        assert.strictEqual(sent.body.result, "waiting");
        assert.notProperty(sent.body, "url");
      }).pipe(withOwner),
    );

    it.live("takes what the plugin leaves out, but no nonsense", () =>
      Effect.gen(function* () {
        yield* insertClan("Alice");
        const members = [
          { name: "Alice", rank: 126 },
          { name: "Bob", rank: 1, joinedOn: "yesterday" },
        ];
        const fine = yield* sendList("Alice", [], { members });
        assert.strictEqual(fine.status, 200);
        for (const fields of [
          { members: [{ name: "Alice", rank: 1000 }] },
          { members, titles: { x: { icon: 1, title: "" } } },
          { members, titles: { 1: { icon: 1, title: "a".repeat(51) } } },
          { members, isAutomatic: "no" },
        ]) {
          const { status } = yield* sendList("Alice", [], fields);
          assert.strictEqual(status, 400);
        }
        assert.deepStrictEqual(codeOf(yield* sendList("Alice", ["Bob"])), [
          400,
          "InvalidRoster",
        ]);
      }).pipe(withOwner),
    );

    it.live("needs the login of staff", () =>
      Effect.gen(function* () {
        yield* insertClan("Alice");
        yield* sendList("Alice", ["Alice"]);
        const bob = yield* logIn("Bob");
        const nobody = yield* newBrowser;
        assert.deepStrictEqual(codeOf(yield* sendList("Bob", ["Bob"])), [
          403,
          "NotClanStaff",
        ]);
        assert.strictEqual((yield* syncsOf(nobody)).status, 401);
        assert.deepStrictEqual(codeOf(yield* syncsOf(bob)), [
          403,
          "NotClanStaff",
        ]);
        for (const decision of ["confirm", "dismiss", "undo"] as const) {
          for (const [browser, username, status] of [
            [nobody, "Alice", 401],
            [bob, "Alice", 409],
            [bob, "Bob", 403],
          ] as const) {
            const answer = yield* decide(browser, decision, 1, username);
            assert.strictEqual(answer.status, status);
          }
        }
        const sql = yield* SqlClient.SqlClient;
        assert.deepStrictEqual(yield* sql`select status from clan_syncs`, [
          { status: "waiting" },
        ]);
      }).pipe(withOwner),
    );

    it.live("tells the plugin who may send one", () =>
      Effect.gen(function* () {
        yield* insertClan("Alice");
        const plugin = yield* newBrowser;
        const mine = (name: string) =>
          plugin.post("/clans/mine", { id: accountIdOf(name) });
        assert.deepStrictEqual((yield* mine("Alice")).body, {
          clan: { name: "The Pax", role: "owner" },
          lastSyncAt: null,
          syncTimes: [],
        });
        for (const name of ["Bob", "Stranger"]) {
          const { status, body } = yield* mine(name);
          assert.deepStrictEqual(
            [status, body],
            [200, { clan: null, lastSyncAt: null, syncTimes: [] }],
          );
        }
      }).pipe(withOwner),
    );
  });
});
