import { Effect, Record, Schema } from "effect";
import { SqlClient, SqlSchema, type Statement } from "effect/sql";
import { createHash } from "node:crypto";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import type { Request } from "../side.ts";
import { Twin } from "../twin.ts";
import { walk } from "../walk.ts";

const Someone = Schema.Struct({ id: Schema.String, username: Schema.String });
type Someone = typeof Someone.Type;

const findSome = Effect.fnUntraced(function* (kind: {
  /** About `a`, their row in `accounts`. */
  readonly where?: Statement.Fragment;
  readonly order?: Statement.Fragment;
  readonly count?: number;
}) {
  const sql = yield* SqlClient.SqlClient;
  const { where = sql`true`, order = sql`md5(a.id)`, count = 50 } = kind;
  const found = yield* SqlSchema.findAll({
    Request: Schema.Void,
    Result: Someone,
    execute: () => sql`
      select a.id, a.username from accounts a
      left join player_items i on i.account_id = a.id
      where ${where} order by ${order}, a.id limit ${count}
    `,
  })(undefined);
  if (found.length === 0) return yield* Effect.die("Nobody is like that");
  return found;
});

/* ---------- a player ---------- */

const visitOnSite = Effect.fnUntraced(function* ({ id, username }: Someone) {
  const twin = yield* Twin;
  const name = encodeURIComponent(username);
  const site = `/profiles/${name}`;
  const activities = `${site}/activities?limit=20`;

  yield* twin.get("site profile", site);
  yield* twin.get("site progress", `${site}/progress`);
  for (const page of ["zulrah", "cox", "prison%20of%20raeun", "sire"]) {
    yield* twin.get("site log page", `${site}/collection-log/${page}`);
  }
  yield* walk("site activities", activities, 3);
  yield* walk(
    "site activities of a type",
    `${activities}&activityTypes=valuable_drop,level_up,nope`,
    2,
  );
  yield* twin.get("plugin account", `/profiles/accounts/${id}`);
  yield* walk(
    "plugin activities",
    `/profiles/accounts/${id}/activities?limit=5`,
    2,
  );
  yield* twin.get(
    "site search",
    `/profiles?q=${encodeURIComponent(username.slice(0, 3))}`,
  );
});

const PARTS = [
  "",
  "/skills",
  "/quests",
  "/achievement-diaries",
  "/combat-achievements",
  "/combat-achievements/tasks",
  "/collection-log",
  "/collection-log/Raids",
  "/collection-log/bosses/the%20nightmare",
  "/personal-bests",
  "/kill-counts",
  "/full",
];

const visitInApi = Effect.fnUntraced(function* ({ username }: Someone) {
  const twin = yield* Twin;
  const v1 = `/v1/accounts/${encodeURIComponent(username)}`;
  for (const part of PARTS) yield* twin.get(`v1 account${part}`, v1 + part);
  yield* walk("v1 activities", `${v1}/activities?limit=50`, 2);
  yield* twin.get(
    "v1 activities of some days",
    `${v1}/activities?activityTypes=new_item_obtained&from=2026-12-01T00:00:00Z&to=2026-12-20`,
  );
});

const visit = (kind: Parameters<typeof findSome>[0]) =>
  Effect.flatMap(
    findSome(kind),
    Effect.forEach(
      (someone) => Effect.andThen(visitOnSite(someone), visitInApi(someone)),
      { discard: true },
    ),
  );

const sql = <A, E, R>(
  use: (sql: SqlClient.SqlClient) => Effect.Effect<A, E, R>,
) => Effect.flatMap(SqlClient.SqlClient, use);

const players: Area = Record.map(
  {
    anyone: () => ({}),
    "the biggest logs": (sql: SqlClient.SqlClient) => ({
      where: sql`i.ids is not null`,
      order: sql`cardinality(i.ids) desc`,
    }),
    "the smallest logs": (sql: SqlClient.SqlClient) => ({
      where: sql`i.ids is not null`,
      order: sql`cardinality(i.ids)`,
    }),
    "who never opened their log": (sql: SqlClient.SqlClient) => ({
      where: sql`i.ids is null`,
    }),
    "who synced before there were tasks": (sql: SqlClient.SqlClient) => ({
      where: sql`exists (
        select from combat_achievement_tiers t where t.account_id = a.id
      ) and not exists (
        select from combat_achievement_varps v where v.account_id = a.id
      )`,
    }),
    supporters: (sql: SqlClient.SqlClient) => ({
      where: sql`a.id in (select account_id from supporters)`,
    }),
    "names that changed": (sql: SqlClient.SqlClient) => ({
      where: sql`a.pending_username is not null
        or a.id in (select account_id from name_changes)`,
    }),
    "names that someone waits for": (sql: SqlClient.SqlClient) => ({
      where: sql`lower(a.username) in (
        select lower(pending_username) from accounts
      )`,
    }),
    "names with strange letters": (sql: SqlClient.SqlClient) => ({
      where: sql`a.username !~ '^[A-Za-z0-9 _-]+$'`,
    }),
    "Ironmen of every kind": (sql: SqlClient.SqlClient) => ({
      where: sql`a.account_type not in (0, 1)`,
    }),
    "Hardcore players": (sql: SqlClient.SqlClient) => ({
      where: sql`a.account_type in (3, 5, 7)`,
      order: sql`md5(a.id || 'x')`,
    }),
  },
  (kind) => sql((client) => visit(kind(client))),
);

/** They have no profile left, but one can still be there for a moment. */
const banned = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, ...others] = yield* findSome({ count: 3 });
  yield* twin.arrange(
    (sql) =>
      sql`
        insert into bans (account_id, username, reason) values
          (${one?.id}, 'One', 'Cheating'),
          (${Player.accountId("nobody")}, 'Nobody', 'Cheating')
      `,
  );
  yield* Effect.forEach(one ? [one, ...others] : others, (someone) =>
    Effect.andThen(visitOnSite(someone), visitInApi(someone)),
  );
  yield* twin.get(
    "plugin account",
    `/profiles/accounts/${Player.accountId("nobody")}`,
  );
});

/* ---------- groups ---------- */

const findGroups = Effect.fnUntraced(function* (count: number) {
  const sql = yield* SqlClient.SqlClient;
  const found = yield* SqlSchema.findAll({
    Request: Schema.Finite,
    Result: Schema.Struct({ name: Schema.String }),
    execute: (count) => sql`
      select group_name as name from accounts where group_name is not null
      group by group_name order by count(*) desc, md5(group_name) limit ${count}
    `,
  })(count);
  return found.map(({ name }) => name);
});

const groups = Effect.gen(function* () {
  const twin = yield* Twin;
  for (const name of yield* findGroups(200)) {
    const path = `/groups/${encodeURIComponent(name)}`;
    yield* twin.get("site group", path);
    yield* twin.get("site group activities", `${path}/activities`);
    yield* twin.get("site group activities", `${path}/activities?page=3`);
    yield* twin.get("v1 group", `/v1${path}`);
    yield* twin.get("v1 group log", `/v1${path}/collection-log`);
    yield* walk("v1 group activities", `/v1${path}/activities?limit=30`, 3);
  }
});

/* ---------- what everyone gets the same of ---------- */

const theRest = Effect.gen(function* () {
  const twin = yield* Twin;
  for (const path of [
    "/manifest",
    "/metrics",
    "/metrics/example-clan",
    "/metrics/event-leaderboards",
    "/v1/drop-rates",
  ]) {
    yield* twin.get(path, path);
    yield* twin.get(`${path} again`, path);
  }
  for (const item of [12921, 12922, 20997, 4151, 1, 0, -1, "1.0", "1e3"]) {
    yield* twin.get("v1 drop rates", `/v1/drop-rates/${item}`);
  }
  const starts = "abcdefghijklmnopqrstuvwxyz0123456789 _-%\\<'";
  for (const start of starts) {
    yield* twin.get("search", `/profiles?q=${encodeURIComponent(start)}`);
    yield* twin.get("search", `/profiles?q=${encodeURIComponent(`i${start}`)}`);
  }
});

/* ---------- models ---------- */

const models = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one, two] = yield* findSome({ count: 2 });
  if (!one || !two) return yield* Effect.die("Too few players");
  const name = one.username.toLowerCase();
  yield* twin.putFile(name, Buffer.from("glTF one"), "model/gltf-binary");
  yield* twin.putFile(`${name}-pet`, Buffer.from("ply pet"), "model/ply");

  for (const { username } of [one, two]) {
    const site = `/profiles/models/${encodeURIComponent(username)}`;
    const v1 = `/v1/accounts/${encodeURIComponent(username)}/model`;
    for (const path of [
      site,
      `${site}/pet`,
      `${site}/face`,
      `${site}/portrait`,
      v1,
      `${v1}/pet`,
    ]) {
      yield* twin.get("model", path);
      yield* twin.get("model again", path);
      const { headers } = yield* twin.get("model, new address", `${path}?new`);
      const etag = headers["etag"] ?? '"none"';
      for (const [i, [name, value]] of (
        [
          ["if-none-match", etag],
          ["if-none-match", `W/${etag}`],
          ["if-none-match", '"other"'],
          ["if-match", '"other"'],
          ["if-modified-since", "Fri, 01 Jan 2100 00:00:00 GMT"],
          ["range", "bytes=0-3"],
          ["origin", "https://example.com"],
          ["origin", "https://www.runeprofile.com"],
        ] as const
      ).entries()) {
        yield* twin.get(`model, asked with ${name}`, `${path}?${i}`, {
          [name]: value,
        });
      }
    }
  }
});

/* ---------- API keys ---------- */

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

const keys = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one] = yield* findSome({ count: 1 });
  yield* twin.arrange(
    (sql) => sql`
      insert into api_keys (id, key_hash, name, tier, active) values
        ('one', ${hashOf("standard")}, 'One', 'standard', true),
        ('two', ${hashOf("partner")}, 'Two', 'partner', true),
        ('three', ${hashOf("old")}, 'Three', 'standard', false)
    `,
  );
  const account = `/accounts/${encodeURIComponent(one?.username ?? "")}`;
  const paths = [
    ...PARTS.map((part) => account + part),
    `${account}/activities`,
    `${account}/model`,
    `${account}/model/pet`,
    "/groups/nobody",
    "/groups/nobody/activities",
    "/groups/nobody/collection-log",
    "/drop-rates",
    "/drop-rates/12922",
  ];
  for (const key of ["standard", "partner", "old", "unknown", ""]) {
    for (const path of paths) {
      yield* twin.get(`v1 with a key: ${key}`, `/v1${path}?key=${key}`, {
        "x-api-key": key,
        origin: "https://example.com",
      });
    }
  }
});

/* ---------- strange requests ---------- */

const strange = Effect.gen(function* () {
  const twin = yield* Twin;
  const [one] = yield* findSome({ count: 1 });
  if (!one) return;
  const name = encodeURIComponent(one.username);

  const names = [
    "nobody",
    "nobody%20here",
    "thirteenchars",
    "%20",
    `%20${name}%20`,
    `%3Cimg=22%3E${name}`,
    "%3Cimg=22%3E",
    "%C3%A6%C3%A6",
    "%F0%9F%98%80",
    "a'b",
    "a;b",
    "a%2Fb",
    "a%25b",
    "a%0Ab",
    name.toUpperCase(),
  ];
  const sites = [
    "/profiles/:name",
    "/profiles/:name/progress",
    "/profiles/:name/activities",
    "/profiles/:name/collection-log/zulrah",
    "/profiles/models/:name",
    "/profiles/models/:name/pet",
    "/profiles/models/:name/face",
    "/groups/:name",
    "/groups/:name/activities",
    ...PARTS.map((part) => `/v1/accounts/:name${part}`),
    "/v1/accounts/:name/activities",
    "/v1/accounts/:name/model",
    "/v1/accounts/:name/model/pet",
    "/v1/groups/:name",
    "/v1/groups/:name/collection-log",
    "/v1/groups/:name/activities",
    "/v1/drop-rates/:name",
  ];
  for (const site of sites) {
    for (const strange of names) {
      yield* twin.get(`strange name, ${site}`, site.replace(":name", strange));
    }
  }

  const queries = [
    "limit=0",
    "limit=1",
    "limit=50",
    "limit=51",
    "limit=abc",
    "limit=1.5",
    "limit=",
    "limit=%205",
    "limit=5.",
    "limit=0x5",
    "limit=%205x",
    "direction=next",
    "direction=prev",
    "direction=up",
    "direction=",
    "cursor=",
    "activityTypes=",
    "activityTypes=nope",
    "activityTypes=maxed,,level_up",
    "from=2026-12-01",
    "from=2026-12-01T00:00:00%2B02:00&to=2026-12-10T10:10:10.123Z",
    "from=2026-12-10&to=2026-12-01",
    "from=nope",
    "to=1",
    "page=0",
    "page=2",
    "page=1.5",
    "page=1000",
    "page=1001",
    "page=x",
    "unknown=1",
  ];
  const [group = ""] = yield* findGroups(1);
  for (const feed of [
    `/profiles/${name}/activities`,
    `/profiles/accounts/${one.id}/activities`,
    `/groups/${encodeURIComponent(group)}/activities`,
    `/v1/accounts/${name}/activities`,
    `/v1/groups/${encodeURIComponent(group)}/activities`,
  ]) {
    for (const query of queries) {
      yield* twin.get(
        `strange request, ${feed.split("/")[1]} feed`,
        `${feed}?${query}`,
      );
    }
  }

  for (const path of [
    "/profiles",
    "/profiles?q=",
    "/profiles?q=%20",
    `/profiles?q=${"a".repeat(50)}`,
    `/profiles?q=${name.toUpperCase()}`,
    "/profiles/accounts/short",
    `/profiles/accounts/${"a".repeat(28)}`,
    `/profiles/accounts/${"a".repeat(28)}/activities`,
    `/profiles/accounts/%20${one.id}`,
    "/profiles/accounts/tlifxqsNyCzxIJnRwtQKuZToQQw=",
    "/profiles/accounts/tlifxqsNyCzxIJnRwtQKuZToQQw=/activities",
    `/profiles/${name}/collection-log/nope`,
    `/profiles/${name}/collection-log/%20`,
    `/profiles/${name}/collection-log/kree%27arra`,
    `/profiles/${name}/collection-log/Kree%E2%80%99arra`,
    `/v1/accounts/${name}/collection-log/nope`,
    `/v1/accounts/${name}/collection-log/bosses/nope`,
    `/v1/accounts/${name}/collection-log/nope/zulrah`,
    "/v1/accounts/nobody/collection-log/nope",
    "/v1/drop-rates/%2012922",
    "/v1/drop-rates/12922.",
    "/v1/drop-rates/12922.5",
    `/v1/groups/${"g".repeat(100)}`,
    `/v1/groups/${"g".repeat(101)}`,
  ]) {
    yield* twin.get("strange request", path);
  }

  for (const method of ["HEAD", "OPTIONS", "POST", "DELETE"]) {
    for (const path of [
      "/profiles?q=a",
      "/manifest",
      "/metrics",
      "/hiscores/normal/nobody",
      `/profiles/models/${name}`,
      `/v1/accounts/${name}`,
      "/v1/drop-rates/12922",
    ]) {
      yield* twin.send(
        `${method} instead of GET`,
        { method, path, headers: { origin: "https://example.com" } },
        { status: undefined },
      );
    }
  }
});

/* ---------- hiscores ---------- */

const ask = (body: string, type = "application/json"): Request => ({
  method: "POST",
  path: "/hiscores/batch",
  headers: { "content-type": type },
  body,
});

const hiscores = Effect.gen(function* () {
  const twin = yield* Twin;
  const good = Player.onHiscores({ Attack: 500 }, { Zulrah: 5 });
  yield* twin.changeSites({
    hiscores: (question) => {
      const player = question.query.get("player");
      if (player === "down") return { status: 503, body: "" };
      if (player === "no json") return { body: "<html>" };
      if (player === "more") return { body: { name: "more", other: [1] } };
      if (player === "slow") return { ...good(question), after: "3 seconds" };
      return player === "gone" ? { status: 404, body: "" } : good(question);
    },
  });
  const names = ["one", "a%20b", "down", "no%20json", "more", "slow", "gone"];
  for (const name of [...names, "%C3%A6", "thirteenchars", "%3Cimg=1%3Eone"]) {
    for (const board of ["normal", "hardcore_main"]) {
      yield* twin.get("hiscores", `/hiscores/${board}/${name}`);
      yield* twin.get("hiscores again", `/hiscores/${board}/${name}`);
    }
  }
  for (const board of [
    "ironman",
    "hardcore_ironman",
    "ultimate",
    "skiller_defence",
    "skiller",
    "nope",
  ]) {
    yield* twin.get("hiscores", `/hiscores/${board}/one`);
  }

  const usernames = names.map(decodeURIComponent);
  yield* twin.send(
    "batch",
    ask(JSON.stringify({ usernames, leaderboard: "normal" })),
    { calls: usernames.length },
  );
  yield* twin.send(
    "batch",
    ask(
      JSON.stringify({
        usernames: ["one", " one ", "One"],
        leaderboard: "ironman",
        more: 1,
      }),
    ),
  );
  for (const body of [
    {},
    { usernames: [], leaderboard: "normal" },
    { usernames: Array.from({ length: 11 }, String), leaderboard: "normal" },
    { usernames: ["thirteenchars"], leaderboard: "normal" },
    { usernames: "one", leaderboard: "normal" },
    { usernames: ["one"], leaderboard: "nope" },
    { usernames: ["one"] },
    null,
  ]) {
    yield* twin.send("batch, invalid", ask(JSON.stringify(body)), {
      status: 400,
    });
  }
  yield* twin.send("batch, not JSON", ask("{"), { status: 500 });
  yield* twin.send("batch, empty", ask(""), { status: 500 });
  yield* twin.send(
    "batch, no type",
    ask(JSON.stringify({ usernames, leaderboard: "normal" }), "text/plain"),
    { status: 400 },
  );
});

export const reads: Area = {
  ...players,
  "who is banned": banned,
  groups,
  "what is the same for everyone": theRest,
  models,
  "API keys": keys,
  "strange requests": strange,
  hiscores,
};
