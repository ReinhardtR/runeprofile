import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { FormData } from "miniflare";
import { createHash } from "node:crypto";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import type { Answer, Request } from "../side.ts";
import { PATREON, type StandIn, patron } from "../sites.ts";
import { Twin } from "../twin.ts";

const { postRequest } = Player;
const PATRON = "twin-patron";

/** The address an answer sends the player to. */
const urlIn = ({ body }: Answer) => {
  const answer = Schema.decodeUnknownOption(
    Schema.Struct({ url: Schema.String }),
  )(body);
  return new URL(answer._tag === "Some" ? answer.value.url : "none:");
};

/** Opens the link of the plugin, so the cookie is there from now on. */
const logIn = Effect.fnUntraced(function* (id: string, page = "profile") {
  const twin = yield* Twin;
  yield* twin.send("link", postRequest("/customize/link", { id, page }));
  yield* twin.send("log in", (link) =>
    postRequest("/customize/session", { token: urlIn(link).hash.slice(1) }),
  );
});

const look = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id, username } = player;
  const saveLook = (look: object, of = username) =>
    postRequest("/customize/look", { username: of, look });
  const mine = { nameEffect: "frost", panelTheme: "blossom" };

  yield* twin.send("logged out", saveLook(mine), { status: 401 });
  yield* logIn(id);
  yield* twin.get("session", "/customize/session");
  yield* twin.send("look, not a supporter", saveLook(mine), { status: 403 });
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, is_early_supporter)
      values (${id}, true)
      on conflict (account_id) do update set is_early_supporter = true
    `,
  );
  yield* twin.send("look", saveLook(mine));
  yield* twin.send("look, unknown", saveLook({ backdrop: "x" }), {
    status: 400,
  });
  yield* twin.send("look, of someone else", saveLook(mine, "Someone Else"), {
    status: 409,
  });
  yield* twin.get("profile", `/profiles/${encodeURIComponent(username)}`);
  yield* twin.send("log out", postRequest("/customize/logout", {}));
  yield* twin.send("logged out", saveLook(mine), { status: 401 });
});

const links = Effect.gen(function* () {
  const twin = yield* Twin;
  const { id } = yield* Player.findQuiet;
  const unknown = Player.accountId("nobody");
  yield* twin.send(
    "link, unknown",
    postRequest("/customize/link", { id: unknown }),
    {
      status: 404,
    },
  );
  yield* twin.send("link", postRequest("/customize/link", { id }));
  yield* twin.later("1 hour");
  yield* twin.send(
    "log in, too late",
    (link) =>
      postRequest("/customize/session", { token: urlIn(link).hash.slice(1) }),
    { status: 401 },
  );
  yield* logIn(id);
  yield* twin.later("200 days");
  yield* twin.get("session, too old", "/customize/session");
});

/** Only its size is looked at. */
const png = (width: number, height: number) => {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new File([view.buffer], "image.png", { type: "image/png" });
};

const clanPage = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const player = yield* Player.findWatched;
  const { id, username, clanName } = player;
  const savePage = (fields: {
    readonly [name: string]: string | File;
  }): Request => {
    const body = new FormData();
    body.set("username", username);
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === "string") body.set(name, value);
      else body.set(name, value);
    }
    return { method: "POST", path: "/customize/clan", body };
  };
  const links = JSON.stringify({ website: "example.org" });

  yield* logIn(id, "clan");
  yield* twin.get("clan, a member", "/customize/clan");
  yield* twin.send("save, a member", savePage({ links }), { status: 403 });
  yield* twin.arrange(
    (sql) => sql`update accounts set clan_rank = 126 where id = ${id}`,
  );
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier, has_patreon_clan_page)
      values (${id}, ${PATRON}, 'clan', true)
      on conflict (account_id) do update set
        patreon_user_id = excluded.patreon_user_id,
        patreon_tier = 'clan', has_patreon_clan_page = true
    `,
  );
  yield* twin.get("clan, the owner", "/customize/clan");
  yield* twin.send("save", savePage({ links, logo: png(256, 256) }));
  yield* twin.send("save, wrong size", savePage({ links, logo: png(9, 9) }), {
    status: 400,
  });
  yield* twin.send("save, again", savePage({ links, logo: png(256, 256) }));
  yield* twin.send("save, without a logo", savePage({ links: "{}", logo: "" }));
  yield* twin.send("save, not JSON", savePage({ links: "{" }), { status: 400 });
  yield* twin.get(
    "the clan",
    `/clans/${encodeURIComponent(clanName ?? "")}?limit=1`,
  );

  // Another profile with the same Patreon, in another clan.
  const [other] = yield* Player.find(
    sql`a.clan_name <> '' and lower(a.clan_name) <> lower(${clanName})
      and not exists (select 1 from supporters s where s.account_id = a.id)
      and not exists (select 1 from clan_pages p where p.clan_name = lower(a.clan_name))`,
    1,
  );
  if (!other) return yield* Effect.die("Nobody is in another clan");
  yield* twin.arrange(
    (sql) => sql`update accounts set clan_rank = 126 where id = ${other.id}`,
  );
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier)
      values (${other.id}, ${PATRON}, 'clan')
    `,
  );
  yield* logIn(other.id, "clan");
  const theirs = { username: other.username, links };
  yield* twin.send("save, has one elsewhere", savePage(theirs), {
    status: 409,
  });
  yield* twin.send("save, and move it", savePage({ ...theirs, move: "true" }));
});

const connecting = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const people = yield* Player.find(
    sql`not exists (select 1 from supporters s where s.account_id = a.id)`,
    3,
  );
  const [one, two, three] = people;
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  const startLogin = (username: string) =>
    postRequest("/customize/patreon/start", { username });
  const finishLogin = (started: Answer) =>
    postRequest("/customize/patreon/finish", {
      code: "code",
      state: urlIn(started).searchParams.get("state"),
    });
  yield* twin.changeSites({
    patreon: ({ path }) => ({
      body: path.endsWith("/token")
        ? { access_token: "access" }
        : {
            data: { id: PATRON },
            included: [patron(PATRON, [PATREON.clanTier])],
          },
    }),
  });

  for (const { id, username } of people) {
    yield* logIn(id);
    yield* twin.send("start", startLogin(username));
    yield* twin.send("finish", finishLogin);
    if (id !== one.id) continue;
    // Free perks, so the Patreon can cover the page of the next one instead.
    yield* twin.arrange(
      (sql) => sql`
        update supporters
        set has_free_clan_perks = true, has_patreon_clan_page = true
        where account_id = ${one.id}
      `,
    );
    yield* twin.arrange(
      (sql) => sql`
        insert into clan_pages (account_id, clan_name)
        values (${two.id}, 'twin clan')
      `,
    );
  }
  yield* twin.send(
    "replace",
    postRequest("/customize/patreon/replace", {
      username: three.username,
      replace: one.username,
    }),
  );
  yield* twin.send(
    "disconnect",
    postRequest("/customize/patreon/disconnect", { username: three.username }),
  );
  yield* twin.send("start", startLogin(three.username));
  yield* twin.send(
    "finish, another state",
    postRequest("/customize/patreon/finish", { code: "code", state: "other" }),
    { status: 400 },
  );
  yield* twin.changeSites({ patreon: () => ({ status: 500, body: "" }) });
  yield* twin.send("start", startLogin(three.username));
  yield* twin.send("finish, Patreon down", finishLogin, { status: 500 });
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/** A token that is there already, so a scenario knows it. */
const insertToken = Effect.fnUntraced(function* (
  accountId: string,
  name: string,
  { kind = "session", expiresIn = "1 day" } = {},
) {
  const twin = yield* Twin;
  const token = sha(name);
  yield* twin.arrange(
    (sql) => sql`
      insert into profile_tokens (token_hash, kind, account_id, expires_at)
      values (${sha(token)}, ${kind}, ${accountId}, twin.now() + ${expiresIn}::interval)
    `,
  );
  return token;
});
const withCookies = (
  request: Request,
  cookies: { readonly [name: string]: string },
): Request => ({
  ...request,
  headers: {
    ...request.headers,
    cookie: Object.entries(cookies)
      .map(([name, value]) => `__Host-${name}=${value}`)
      .join("; "),
  },
});

const tokens = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, two, banned] = yield* Player.find(
    (yield* SqlClient.SqlClient)`true`,
    3,
  );
  if (!one || !two || !banned) return yield* Effect.die("Too few players");
  const logInWith = (token: string) =>
    postRequest("/customize/session", { token });
  const readSession = (session: string): Request =>
    withCookies({ method: "GET", path: "/customize/session" }, { session });

  const link = yield* insertToken(one.id, "link", { kind: "link" });
  const session = yield* insertToken(two.id, "session");
  yield* twin.send("a link as a session", readSession(link), { status: 401 });
  yield* twin.send("a session as a link", logInWith(session), { status: 401 });
  yield* twin.send("a session", readSession(session));
  yield* twin.sendTogether(
    "a link twice at once",
    one.id,
    [logInWith(link), logInWith(link)],
    { status: undefined },
  );
  yield* twin.send("a used link", logInWith(link), { status: 401 });
  const replaced = yield* insertToken(two.id, "replaced", { kind: "link" });
  yield* twin.send(
    "a new link",
    postRequest("/customize/link", { id: two.id }),
  );
  yield* twin.send("the link before it", logInWith(replaced), { status: 401 });
  yield* twin.send("a hash instead of a session", readSession(sha(session)), {
    status: 401,
  });
  for (const wrong of ["", "x", `${session}0`, session.toUpperCase(), "'"]) {
    yield* twin.send("a wrong session", readSession(wrong), { status: 401 });
  }

  for (const expiresIn of ["2 seconds", "1 second", "0 seconds"]) {
    const old = yield* insertToken(one.id, expiresIn, { expiresIn });
    yield* twin.send(`a session with ${expiresIn} left`, readSession(old), {
      status: undefined,
    });
  }

  const theirs = yield* insertToken(banned.id, "theirs");
  const theirLink = yield* insertToken(banned.id, "their link", {
    kind: "link",
  });
  yield* twin.arrange(
    (sql) => sql`
      insert into bans (account_id, username, reason)
      values (${banned.id}, ${banned.username}, 'test')
    `,
  );
  yield* twin.send(
    "banned",
    postRequest("/customize/link", { id: banned.id }),
    {
      status: 403,
    },
  );
  yield* twin.send("banned, a session", readSession(theirs), {
    status: undefined,
  });
  yield* twin.send("banned, a link", logInWith(theirLink), {
    status: undefined,
  });

  yield* twin.send(
    "log out without a session",
    withCookies(postRequest("/customize/logout", {}), {}),
  );
});

const badInput = Effect.gen(function* () {
  const twin = yield* Twin;
  const { id, username } = yield* Player.findWatched;
  const session = yield* insertToken(id, "session");
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, is_early_supporter)
      values (${id}, true)
      on conflict (account_id) do update set is_early_supporter = true
    `,
  );
  const refuse = (path: string, body: unknown) =>
    twin.send(
      `bad ${path.slice("/customize/".length)}`,
      withCookies(postRequest(path, body), { session }),
      { status: 400 },
    );
  for (const body of [{}, { id: 1 }, { id: "short" }, { id, page: "x" }, []]) {
    yield* refuse("/customize/link", body);
  }
  for (const token of [undefined, null, 1, "", "a".repeat(63)]) {
    yield* refuse("/customize/session", { token });
  }
  for (const body of [
    { look: {} },
    { username },
    { username, look: null },
    { username, look: "ember" },
    { username, look: { nameEffect: null } },
    { username, look: { nameEffect: "toString" } },
    { username, look: { panelTheme: ["blossom"] } },
  ]) {
    yield* refuse("/customize/look", body);
  }
  yield* refuse("/customize/patreon/start", {});
  yield* refuse("/customize/patreon/disconnect", {});
  yield* refuse("/customize/patreon/replace", { username });
  yield* refuse("/customize/patreon/finish", { code: "code" });
  yield* refuse("/customize/patreon/finish", { code: "", state: "a" });
  yield* refuse("/customize/patreon/finish", {
    code: "a".repeat(501),
    state: "a",
  });

  const headers = { "content-type": "application/json" };
  for (const [what, body, status] of [
    ["link, not JSON", "{", 500],
    ["link, empty", "", 500],
    ["link, null", "null", 400],
    ["link, a text", '"text"', 400],
  ] as const) {
    yield* twin.send(
      what,
      { method: "POST", path: "/customize/link", headers, body },
      { status },
    );
  }
  yield* twin.send(
    "more than there is",
    withCookies(
      postRequest("/customize/look", {
        username,
        more: 1,
        look: { nameEffect: "ember", more: 1 },
      }),
      { session },
    ),
  );
  yield* twin.send(
    "takes a look off",
    withCookies(postRequest("/customize/look", { username, look: {} }), {
      session,
    }),
  );

  for (const origin of ["https://runeprofile.com", "https://evil.example"]) {
    const asked = { origin, cookie: `__Host-session=${session}` };
    yield* twin.get(`from ${origin}`, "/customize/session", asked);
    yield* twin.send(
      `OPTIONS from ${origin}`,
      {
        method: "OPTIONS",
        path: "/customize/look",
        headers: {
          origin,
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      },
      { status: 204 },
    );
  }
});

/** Someone who pays for a clan page, with a way to save it. */
const payForPage = Effect.fnUntraced(function* (
  player: { readonly id: string; readonly username: string },
  rank: number | null,
) {
  const twin = yield* Twin;
  const { id, username } = player;
  yield* twin.arrange(
    (sql) => sql`update accounts set clan_rank = ${rank} where id = ${id}`,
  );
  yield* twin.arrange((sql) => sql`delete from clan_pages`);
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier)
      values (${id}, ${`patron ${id}`}, 'clan')
      on conflict (account_id) do update set
        patreon_user_id = excluded.patreon_user_id, patreon_tier = 'clan',
        has_patreon_clan_page = false, has_free_clan_perks = false,
        is_clan_editor = false
    `,
  );
  const session = yield* insertToken(id, `session of ${id}`);
  return {
    readPage: withCookies(
      { method: "GET", path: "/customize/clan" },
      { session },
    ),
    savePage: (
      fields: ReadonlyArray<readonly [string, string | File]> = [],
    ) => {
      const body = new FormData();
      const all = [["username", username], ["links", "{}"], ...fields] as const;
      const names = new Set(fields.map(([name]) => name));
      all
        .filter(([name], i) => i >= 2 || !names.has(name))
        .forEach(([name, value]) =>
          typeof value === "string"
            ? body.append(name, value)
            : body.append(name, value),
        );
      return withCookies(
        { method: "POST", path: "/customize/clan", body },
        { session },
      );
    },
  };
});

const editors = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id } = player;
  const { readPage, savePage } = yield* payForPage(player, 125);
  const changeSupporter = (columns: Record<string, unknown>) =>
    twin.arrange(
      (sql) =>
        sql`update supporters set ${sql.update(columns)} where account_id = ${id}`,
    );
  const changeClan = (clanName: string | null, rank = 126) =>
    twin.arrange(
      (sql) => sql`
        update accounts set clan_name = ${clanName}, clan_rank = ${rank}
        where id = ${id}
      `,
    );
  const setStatus = (status: string) =>
    twin.arrange((sql) => sql`update clan_pages set status = ${status}`);
  const attempt = Effect.fnUntraced(function* (who: string, status: number) {
    yield* twin.send(`${who}, reads`, readPage);
    yield* twin.send(`${who}, saves`, savePage(), { status });
  });

  yield* attempt("the deputy", 403);
  yield* changeSupporter({ isClanEditor: true });
  yield* attempt("an editor", 200);
  yield* changeSupporter({ patreonTier: "supporter" });
  yield* attempt("an editor of a lower tier", 403);
  yield* changeSupporter({ hasFreeClanPerks: true });
  yield* attempt("an editor with free perks", 200);
  yield* changeSupporter({ hasFreeClanPerks: false, isClanEditor: false });
  yield* changeSupporter({ patreonTier: "clan" });
  yield* changeClan("");
  yield* attempt("an owner of nothing", 403);
  yield* changeClan(null);
  yield* attempt("someone without a clan", 403);
  yield* changeClan("Twin Clan");
  yield* attempt("an owner", 200);
  yield* setStatus("approved");
  yield* changeClan("TWIN CLAN");
  yield* attempt("an owner, of the same name", 200);
  yield* changeClan("Twin Clan 2");
  yield* attempt("an owner, of another clan", 200);
  yield* setStatus("blocked");
  yield* attempt("an owner we blocked", 403);
  yield* changeClan("Twin Clan 3");
  yield* attempt("an owner we blocked, of another clan", 403);
  yield* twin.send(
    "someone else's profile",
    savePage([["username", "Someone Else"]]),
    { status: 409 },
  );
});

/** Only its size is looked at. */
const jpeg = (width: number, height: number) => {
  const view = new DataView(new ArrayBuffer(40));
  [0xffd8, 0xffe0, 6, 0, 0, 0xffc0, 17].forEach((value, i) =>
    view.setUint16(i * 2, value),
  );
  view.setUint16(15, height);
  view.setUint16(17, width);
  return new File([view.buffer], "image.jpg", { type: "image/jpeg" });
};

const uploads = Effect.gen(function* () {
  const twin = yield* Twin;
  const { savePage } = yield* payForPage(yield* Player.findWatched, 126);
  const fileOf = (size: number) =>
    new File([new Uint8Array(size)], "image.png", { type: "image/png" });
  const MB = 1024 * 1024;
  const logo = png(256, 256);
  const banner = jpeg(1184, 720);

  yield* twin.send(
    "both",
    savePage([
      ["logo", logo],
      ["banner", banner],
    ]),
  );
  yield* twin.send("nothing new", savePage());
  yield* twin.send("a new banner", savePage([["banner", banner]]));
  yield* twin.send("no banner", savePage([["banner", ""]]));
  for (const [what, fields, status] of [
    ["logo, too large", [["logo", fileOf(MB + 1)]], 400],
    ["just not too large", [["logo", fileOf(MB)]], 400],
    [
      "two of them",
      [
        ["logo", fileOf(MB)],
        ["banner", fileOf(MB)],
      ],
      400,
    ],
    ["empty", [["logo", fileOf(0)]], 400],
    ["a banner as the logo", [["logo", banner]], 400],
    ["a logo as the banner", [["banner", logo]], 400],
    ["another size", [["banner", jpeg(720, 1184)]], 400],
    ["a page", [["logo", new File(["<html></html>"], "a.png")]], 400],
    ["cut off", [["banner", new File([new Uint8Array([255, 216])], "a")]], 400],
    ["text", [["logo", "logo.png"]], 400],
    ["links as a file", [["links", logo]], 400],
    ["no links", [["links", ""]], 400],
    ["a list of links", [["links", "[]"]], 400],
    ["a number as a link", [["links", '{"website":1}']], 400],
    ["another site", [["links", '{"discord":"example.org"}']], 400],
    ["a login in a link", [["links", '{"website":"a@example.org"}']], 400],
    ["a long link", [["links", `{"website":"a.org/${"a".repeat(200)}"}`]], 400],
    ["move, but not true", [["move", "false"]], 400],
  ] as const) {
    yield* twin.send(what, savePage(fields), { status });
  }
  yield* twin.send(
    "links and more",
    savePage([
      [
        "links",
        '{"discord":" http://discord.gg/pax ","youtube":"","twitch":"www.twitch.tv/pax","more":1}',
      ],
      ["more", "1"],
    ]),
  );
  yield* twin.send(
    "clan, not a form",
    {
      ...postRequest("/customize/clan", {}),
      headers: { ...savePage().headers, "content-type": "application/json" },
    },
    { status: 400 },
  );
});

const troubles = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const people = yield* Player.find(
    sql`not exists (select 1 from supporters s where s.account_id = a.id)`,
    3,
  );
  const [one, two, three] = people;
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  /** As if they started before, as the session is known. */
  const sessions = new Map<string, string>();
  for (const { id } of people) {
    sessions.set(id, yield* insertToken(id, `session of ${id}`));
  }
  const finishLogin = ({ id }: { readonly id: string }): Request => {
    const session = sessions.get(id) ?? "";
    return withCookies(
      postRequest("/customize/patreon/finish", {
        code: "code",
        state: "state",
      }),
      { session, "patreon-state": `state.${sha(session)}` },
    );
  };
  const patreonSays = (
    identity: ReturnType<StandIn>,
    token: ReturnType<StandIn> = { body: { access_token: "access" } },
  ) =>
    twin.changeSites({
      patreon: ({ path }) => (path.endsWith("/token") ? token : identity),
    });
  const says = (included: ReadonlyArray<object>) => ({
    body: { data: { id: PATRON }, included },
  });

  for (const [what, identity] of [
    ["is down", { status: 503, body: "" }],
    ["sends a page", { body: "<html></html>" }],
    ["sends something else", { body: { data: {} } }],
  ] as const) {
    yield* patreonSays(identity);
    yield* twin.send(`Patreon ${what}`, finishLogin(one), { status: 500 });
  }
  yield* patreonSays(says([]), { status: 401, body: { error: "invalid" } });
  yield* twin.send("a code that isn't right", finishLogin(one), {
    status: 500,
  });

  yield* patreonSays({ body: { data: { id: PATRON } } });
  yield* twin.send("someone who isn't a member", finishLogin(one));
  yield* patreonSays(says([patron(PATRON, ["1"]), { type: "tier", id: "1" }]));
  yield* twin.send("a member of someone else", finishLogin(one));
  yield* patreonSays(says([patron(PATRON, [PATREON.supporterTier])]));
  yield* twin.send("a supporter", finishLogin(one));
  yield* twin.send("a supporter, again", finishLogin(one));
  yield* patreonSays(
    says([patron(PATRON, [PATREON.supporterTier, PATREON.clanTier])]),
  );
  yield* twin.sendTogether("two answers at once", two.id, [
    finishLogin(two),
    finishLogin(two),
  ]);

  yield* twin.send("a third profile", finishLogin(three));
  const session = sessions.get(three.id) ?? "";
  const { username } = three;
  const replace = (name: string) =>
    postRequest("/customize/patreon/replace", { username, replace: name });
  // From here on the cookie of the replace token comes from the answer.
  const choose = (name: string) =>
    twin.send(
      `replace ${name === one.username ? "the first" : "nobody"}`,
      ({ headers }) => {
        const cookie = /__Host-patreon-choice=([^;]+)/.exec(
          headers["set-cookie"] ?? "",
        )?.[1];
        return withCookies(replace(name), {
          session,
          ...(cookie !== undefined && { "patreon-choice": cookie }),
        });
      },
      { status: undefined },
    );
  yield* choose("Someone Else");
  yield* twin.send(
    "replace without the token",
    withCookies(replace(one.username), { session }),
    { status: 400 },
  );
  yield* twin.send(
    "replace with a token of our own",
    withCookies(replace(one.username), {
      session,
      "patreon-choice": `${PATRON}.${sha(session)}.9999999999999.AAAA`,
    }),
    { status: 400 },
  );
  yield* twin.send("a third profile", finishLogin(three));
  yield* twin.later("16 minutes");
  yield* choose(one.username);
  yield* twin.send("a third profile", finishLogin(three));
  yield* choose(one.username);
  yield* twin.send("a profile that was replaced", finishLogin(one));
  yield* twin.send(
    "disconnect",
    withCookies(postRequest("/customize/patreon/disconnect", { username }), {
      session,
    }),
  );
  yield* twin.send(
    "disconnect again",
    withCookies(postRequest("/customize/patreon/disconnect", { username }), {
      session,
    }),
  );
});

export const customize: Area = {
  "how a profile looks": look,
  "links and sessions that end": links,
  "links and sessions of others": tokens,
  "input that isn't right": badInput,
  "a clan's page": clanPage,
  "who may change a clan's page": editors,
  "images and links": uploads,
  "connecting Patreon": connecting,
  "connecting when something is wrong": troubles,
};
