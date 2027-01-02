import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { FormData } from "miniflare";

import * as Player from "../player.ts";
import type { Request } from "../side.ts";
import { PATRON_ID } from "../sites.ts";
import { Twin } from "../twin.ts";
import { insertToken, logIn, withCookies } from "./customize-login.ts";

const { postRequest } = Player;

/** Only its size is looked at. */
const png = (width: number, height: number) => {
  const view = new DataView(new ArrayBuffer(24));
  [0x89504e47, 0x0d0a1a0a, 13, 0x49484452, width, height].forEach((value, i) =>
    view.setUint32(i * 4, value),
  );
  return new File([view.buffer], "image.png", { type: "image/png" });
};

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

/** Only the new side has clans that someone owns. */
const claimClan = Effect.fnUntraced(function* (id: string) {
  const twin = yield* Twin;
  yield* twin.arrange(
    Effect.fnUntraced(function* (sql) {
      const tables = yield* sql`
        select from pg_tables where schemaname = 'public' and tablename = 'clans'
      `;
      if (tables.length === 0) return;
      yield* sql`
        insert into clans (name, owner_id)
        select clan_name, id from accounts where id = ${id}
        on conflict (lower(name)) where name_lost_at is null
        do update set owner_id = excluded.owner_id
      `;
    }),
  );
});

export const clanPage = Effect.gen(function* () {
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
  yield* claimClan(id);
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier, has_patreon_clan_page)
      values (${id}, ${PATRON_ID}, 'clan', true)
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
  yield* claimClan(other.id);
  yield* twin.arrange(
    (sql) => sql`
      insert into supporters (account_id, patreon_user_id, patreon_tier)
      values (${other.id}, ${PATRON_ID}, 'clan')
    `,
  );
  yield* logIn(other.id, "clan");
  const theirs = { username: other.username, links };
  yield* twin.send("save, has one elsewhere", savePage(theirs), {
    status: 409,
  });
  yield* twin.send("save, and move it", savePage({ ...theirs, move: "true" }));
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

export const editors = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id } = player;
  const { readPage, savePage } = yield* payForPage(player, 125);
  const changeSupporter = (columns: Record<string, unknown>) =>
    twin.arrange(
      (sql) =>
        sql`update supporters set ${sql.update(columns)} where account_id = ${id}`,
    );
  const changeClan = (clanName: string | null) =>
    twin.arrange(
      (sql) => sql`
        update accounts set clan_name = ${clanName}, clan_rank = 126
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

export const uploads = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { savePage } = yield* payForPage(player, 126);
  yield* claimClan(player.id);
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
