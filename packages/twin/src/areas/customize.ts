import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import type { Request } from "../side.ts";
import { Twin } from "../twin.ts";
import { clanPage, editors, uploads } from "./customize-clan.ts";
import {
  insertToken,
  logIn,
  sha,
  urlIn,
  withCookies,
} from "./customize-login.ts";
import { connecting, troubles } from "./customize-patreon.ts";

const { postRequest } = Player;

const giveEarlySupport = (id: string) =>
  Twin.use((twin) =>
    twin.arrange(
      (sql) => sql`
        insert into supporters (account_id, is_early_supporter)
        values (${id}, true)
        on conflict (account_id) do update set is_early_supporter = true
      `,
    ),
  );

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
  yield* giveEarlySupport(id);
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
  yield* giveEarlySupport(id);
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
