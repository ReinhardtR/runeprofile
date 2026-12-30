import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { FormData } from "miniflare";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import type { Answer, Request } from "../side.ts";
import { PATREON, patron } from "../sites.ts";
import { Twin } from "../twin.ts";

const { post } = Player;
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
  yield* twin.send("link", post("/customize/link", { id, page }));
  yield* twin.send("log in", (link) =>
    post("/customize/session", { token: urlIn(link).hash.slice(1) }),
  );
});

const look = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id, username } = player;
  const save = (look: object, of = username) =>
    post("/customize/look", { username: of, look });
  const mine = { nameEffect: "frost", panelTheme: "blossom" };

  yield* twin.send("logged out", save(mine), { status: 401 });
  yield* logIn(id);
  yield* twin.get("session", "/customize/session");
  yield* twin.send("look, not a supporter", save(mine), { status: 403 });
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, is_early_supporter)
      values (${id}, true)
      on conflict (account_id) do update set is_early_supporter = true
    `,
  );
  yield* twin.send("look", save(mine));
  yield* twin.send("look, unknown", save({ backdrop: "x" }), { status: 400 });
  yield* twin.send("look, of someone else", save(mine, "Someone Else"), {
    status: 409,
  });
  yield* twin.get("profile", `/profiles/${encodeURIComponent(username)}`);
  yield* twin.send("log out", post("/customize/logout", {}));
  yield* twin.send("logged out", save(mine), { status: 401 });
});

const links = Effect.gen(function* () {
  const twin = yield* Twin;
  const { id } = yield* Player.findQuiet;
  const unknown = Player.accountId("nobody");
  yield* twin.send("link, unknown", post("/customize/link", { id: unknown }), {
    status: 404,
  });
  yield* twin.send("link", post("/customize/link", { id }));
  yield* twin.later("1 hour");
  yield* twin.send(
    "log in, too late",
    (link) => post("/customize/session", { token: urlIn(link).hash.slice(1) }),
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
  const save = (fields: {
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
  yield* twin.send("save, a member", save({ links }), { status: 403 });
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
  yield* twin.send("save", save({ links, logo: png(256, 256) }));
  yield* twin.send("save, wrong size", save({ links, logo: png(9, 9) }), {
    status: 400,
  });
  yield* twin.send("save, again", save({ links, logo: png(256, 256) }));
  yield* twin.send("save, without a logo", save({ links: "{}", logo: "" }));
  yield* twin.send("save, not JSON", save({ links: "{" }), { status: 400 });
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
  yield* twin.send("save, has one elsewhere", save(theirs), { status: 409 });
  yield* twin.send("save, and move it", save({ ...theirs, move: "true" }));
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
  const start = (username: string) =>
    post("/customize/patreon/start", { username });
  const finish = (started: Answer) =>
    post("/customize/patreon/finish", {
      code: "code",
      state: urlIn(started).searchParams.get("state"),
    });
  yield* twin.change({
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
    yield* twin.send("start", start(username));
    yield* twin.send("finish", finish);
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
    post("/customize/patreon/replace", {
      username: three.username,
      replace: one.username,
    }),
  );
  yield* twin.send(
    "disconnect",
    post("/customize/patreon/disconnect", { username: three.username }),
  );
  yield* twin.send("start", start(three.username));
  yield* twin.send(
    "finish, another state",
    post("/customize/patreon/finish", { code: "code", state: "other" }),
    { status: 400 },
  );
  yield* twin.change({ patreon: () => ({ status: 500, body: "" }) });
  yield* twin.send("start", start(three.username));
  yield* twin.send("finish, Patreon down", finish, { status: 500 });
});

export const customize: Area = {
  "how a profile looks": look,
  "links and sessions that end": links,
  "a clan's page": clanPage,
  "connecting Patreon": connecting,
};
