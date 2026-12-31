import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { FormData } from "miniflare";

import {
  HARDCORE_MAIN_ACCOUNT_TYPE_ID,
  getLevelXpThreshold,
} from "@runeprofile/runescape";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import { Twin } from "../twin.ts";

const profileOf = (username: string) =>
  `/profiles/${encodeURIComponent(username)}`;

/** Everything a visitor can see of someone. */
const visit = Effect.fnUntraced(function* (username: string) {
  const twin = yield* Twin;
  const path = profileOf(username);
  yield* twin.get("profile", path);
  yield* twin.get("progress", `${path}/progress`);
  yield* twin.get("activities", `${path}/activities?limit=20`);
});

const NOT_FOUND = () => ({ status: 404, body: "" });
const DOWN = () => ({ status: 503, body: "" });

const NEW_NAME = "Twin Tester";

const newPlayer = Effect.gen(function* () {
  const player = yield* Player.findQuiet;
  return {
    ...Player.syncOf(player),
    id: Player.accountId("twin/new"),
    username: NEW_NAME,
  };
});

const progress = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const sync = Player.syncOf(player);
  yield* twin.send("sync, nothing new", Player.syncRequest(sync));
  yield* twin.send("sync, again", Player.syncRequest(sync));
  const later = Player.withProgress(sync);
  yield* twin.send("sync, progress", Player.syncRequest(later));
  yield* visit(player.username);

  yield* twin.later("25 hours");
  yield* twin.send(
    "sync, the next day",
    Player.syncRequest({
      ...later,
      eventSource: "LOGOUT",
      skills: { ...later.skills, Fishing: (later.skills["Fishing"] ?? 0) + 5 },
    }),
  );
  yield* visit(player.username);
});

const olderPlugins = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const sync = Player.syncOf(player);
  const later = Player.withProgress(sync);
  yield* twin.send(
    "sync, older",
    Player.syncRequest(Player.inOlderFormat(sync)),
  );
  yield* twin.send(
    "sync, older",
    Player.syncRequest(Player.inOlderFormat(later)),
  );
  yield* visit(player.username);
  yield* twin.send(
    "sync, oldest",
    Player.syncRequest(Player.inOldestFormat(later)),
  );
  yield* visit(player.username);
});

const pickedUp = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const sync = Player.syncOf(player);
  const [item = 0] = player.itemIds;
  const pet = 12921;
  yield* twin.send(
    "sync, items picked up",
    Player.syncRequest({
      ...sync,
      items: {},
      itemDeltas: { [item]: 3, 4151: 1 },
    }),
  );
  yield* twin.send(
    "sync, a pet",
    Player.syncRequest({ ...sync, items: { ...sync.items, [pet]: 1 } }),
  );
  yield* twin.send(
    "sync, the pet again",
    Player.syncRequest({ ...sync, items: {}, itemDeltas: { [pet]: 1 } }),
  );
  yield* visit(player.username);
});

const newProfile = Effect.gen(function* () {
  const twin = yield* Twin;
  const sync = yield* newPlayer;
  yield* twin.send("sync, new", Player.syncRequest(sync));
  yield* visit(NEW_NAME);
  yield* twin.send(
    "sync, progress",
    Player.syncRequest(Player.withProgress(sync)),
  );
  yield* visit(NEW_NAME);
  yield* twin.send("delete", {
    method: "DELETE",
    path: `/profiles/${encodeURIComponent(sync.id)}`,
  });
  yield* twin.get("profile, deleted", profileOf(NEW_NAME));
});

/** What a private server gives everyone. */
const fakeProfile = Effect.gen(function* () {
  const twin = yield* Twin;
  const sync = yield* newPlayer;
  const at99 = getLevelXpThreshold(99);
  const fake = Player.syncRequest({
    ...sync,
    skills: Object.fromEntries(
      Object.keys(sync.skills).map((skill) => [skill, at99]),
    ),
  });
  yield* twin.changeSites({ hiscores: DOWN });
  yield* twin.send("fake, hiscores down", fake, { status: 500 });
  yield* twin.changeSites({ hiscores: NOT_FOUND });
  for (const time of ["first", "second", "third", "fourth"]) {
    yield* twin.send(`fake, the ${time} time`, fake, { status: 403 });
    yield* twin.later("3 days");
  }
  yield* twin.send("fake, banned", Player.syncRequest(sync), { status: 403 });
});

const names = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const [one, two, three] = yield* Player.find(sql`a.account_type = 0`, 3);
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  yield* twin.putFile(one.username.toLowerCase(), Buffer.from("one"), "a/b");
  yield* twin.putFile(two.username.toLowerCase(), Buffer.from("two"), "a/b");
  const sync = (player: Player.Player, username: string) =>
    Player.syncRequest({ ...Player.syncOf(player), username });

  // Everybody was here just now, so nobody loses a name.
  yield* twin.arrange(
    (sql) =>
      sql`update accounts set updated_at = twin.now() where id in ${sql.in([one.id, two.id, three.id])}`,
  );
  yield* twin.send("name, taken", sync(one, two.username));
  yield* twin.send("name, free", sync(three, NEW_NAME));
  yield* twin.send("name, swapped", sync(two, one.username));
  yield* visit(one.username);
  yield* visit(two.username);

  yield* twin.changeSites({
    hiscores: Player.onHiscores(Player.syncOf(three).skills),
    wiseOldMan: () => ({
      body: [
        {
          oldName: NEW_NAME,
          newName: one.username,
          resolvedAt: "2027-01-02T00:00:00.000Z",
        },
      ],
    }),
  });
  yield* twin.later("3 days");
  yield* twin.send("name, proven", sync(three, one.username));
  yield* visit(one.username);
  yield* twin.later("40 days");
  yield* twin.send("name, of someone gone", sync(three, two.username));
  yield* visit(two.username);
});

const together = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const sync = Player.syncOf(player);
  const later = Player.withProgress(sync);
  yield* twin.sendTogether("the first sync of the day twice", player.id, [
    Player.syncRequest(sync),
    Player.syncRequest(sync),
  ]);
  yield* twin.sendTogether("the same sync twice", player.id, [
    Player.syncRequest(later),
    Player.syncRequest(later),
  ]);
  yield* visit(player.username);
  yield* twin.sendTogether("a sync and a drop", player.id, [
    Player.syncRequest(Player.withProgress(later)),
    Player.postRequest("/profiles/activities", {
      id: player.id,
      activities: [
        { type: "valuable_drop", data: { itemId: 20997, value: 1.5e9 } },
      ],
    }),
  ]);
  yield* visit(player.username);

  const someoneNew = yield* newPlayer;
  yield* twin.sendTogether("a new player twice", someoneNew.id, [
    Player.syncRequest(someoneNew),
    Player.syncRequest(someoneNew),
  ]);
});

const sitesInTrouble = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { killCounts: _, ...sync } = Player.syncOf(player);
  yield* twin.arrange(
    (sql) =>
      sql`update boss_records set kill_counts = '{}' where account_id = ${player.id}`,
  );
  yield* twin.changeSites({ hiscores: DOWN });
  yield* twin.send("hiscores down", Player.syncRequest(sync));
  yield* twin.send("hiscores down, again", Player.syncRequest(sync));
  yield* twin.later("1 hour");
  yield* twin.changeSites({ hiscores: NOT_FOUND });
  yield* twin.send("hiscores, not ranked", Player.syncRequest(sync));
  yield* twin.later("1 hour");
  yield* twin.changeSites({
    hiscores: Player.onHiscores(sync.skills, { Zulrah: 1234, Vorkath: 7 }),
  });
  yield* twin.send("hiscores back", Player.syncRequest(sync));
  yield* twin.changeSites({
    hiscores: Player.onHiscores(sync.skills, { Zulrah: 1500, Vorkath: 8 }),
  });
  yield* twin.send("hiscores, a milestone", Player.syncRequest(sync));

  const drop = Player.postRequest("/profiles/activities", {
    id: player.id,
    activities: [
      { type: "valuable_drop", data: { itemId: 20997, value: 1.5e9 } },
    ],
  });
  const ok = { body: { id: "1" } };
  yield* twin.changeSites({
    discord: () => ({ status: 403, body: { code: 50013, message: "No" } }),
  });
  yield* twin.send("discord refuses", drop, { calls: 1 });
  yield* twin.changeSites({
    discord: () => ({ status: 404, body: { code: 10003, message: "Gone" } }),
  });
  yield* twin.send("discord, no channel", drop, { calls: 1 });
  yield* twin.later("25 hours");
  yield* twin.send("discord, still no channel", drop, { calls: 1 });
  yield* twin.send("discord, given up", drop);
  yield* twin.later("2 hours");
  yield* twin.changeSites({
    discord: ({ times }) =>
      times === 1
        ? {
            status: 429,
            headers: { "retry-after": "1" },
            body: { retry_after: 1 },
          }
        : ok,
  });
  yield* twin.send("discord, too many", drop, { calls: 4 });
  yield* twin.changeSites({ discord: () => ({ ...ok, after: "300 millis" }) });
  yield* twin.send("discord, slow", drop, { calls: 1 });
  yield* visit(player.username);
});

const otherWrites = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id, username, killCounts } = player;
  const kills = killCounts["zulrah"] ?? 0;
  yield* twin.send(
    "boss records",
    Player.postRequest("/profiles/boss-records", {
      id,
      killCounts: { zulrah: (Math.floor(kills / 1000) + 1) * 1000, junk: -5 },
      personalBests: { zulrah: 40.2, "the gauntlet": 500 },
    }),
  );
  const drop = (itemId: number, value: number) => ({
    type: "valuable_drop",
    data: { itemId, value },
  });
  yield* twin.send(
    "drops",
    Player.postRequest("/profiles/activities", {
      id,
      activities: [drop(20997, 1.5e9), drop(4151, 1_600_000)],
    }),
  );
  yield* twin.send(
    "default page",
    Player.postRequest("/profiles/set-default-clog-page", {
      id,
      page: "Zulrah",
    }),
  );
  const { body } = yield* twin.get(
    "own activities",
    `/profiles/accounts/${encodeURIComponent(id)}/activities?limit=3`,
  );
  const [activityId] = /[0-9a-f-]{36}/.exec(JSON.stringify(body)) ?? [];
  yield* twin.send("delete an activity", {
    method: "DELETE",
    path: `/profiles/accounts/${encodeURIComponent(id)}/activities/${activityId}`,
  });
  const form = new FormData();
  form.set("accountId", id);
  form.set("model", new File(["a model"], "model.glb"));
  form.set("petModel", new File(["a pet"], "pet.glb"));
  yield* twin.send("models", {
    method: "POST",
    path: "/profiles/models",
    body: form,
  });
  yield* twin.get("model", `/profiles/models/${encodeURIComponent(username)}`);
  yield* visit(username);
});

/**
 * The old code looks at bans while it caches what we have of a player, unless
 * that is cached already. Which one is first is up to chance.
 */
const syncBeforeBan = (sync: Player.Sync) =>
  Effect.flatMap(Twin, (twin) =>
    twin.send("sync, before a ban", Player.syncRequest(sync)),
  );

const refused = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findQuiet;
  const sync = Player.syncOf(player);
  const wrong = { status: 400 };
  yield* twin.send("no body", Player.syncRequest({}), wrong);
  yield* twin.send(
    "short id",
    Player.syncRequest({ ...sync, id: "short" }),
    wrong,
  );
  yield* twin.send(
    "too much xp",
    Player.syncRequest({ ...sync, skills: { Attack: 200_000_001 } }),
    wrong,
  );
  yield* twin.send(
    "someone unknown",
    Player.postRequest("/profiles/boss-records", {
      id: Player.accountId("nobody"),
    }),
    { status: 404 },
  );
  yield* syncBeforeBan(sync);
  yield* twin.arrange(
    (sql) =>
      sql`insert into bans (account_id, username, reason) values (${player.id}, ${player.username}, 'test')`,
  );
  yield* twin.send("banned", Player.syncRequest(sync), { status: 403 });
});

const fullResync = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  yield* twin.arrange(
    (sql) =>
      sql`update accounts set force_resync = true, force_resync_items = true where id = ${player.id}`,
  );
  const sync = Player.withProgress(Player.syncOf(player));
  yield* twin.send("sync, all of it", Player.syncRequest(sync));
  yield* visit(player.username);
});

/** What they send when nothing changed, when something did, and once more. */
const play = Effect.fnUntraced(function* (kind: string, player: Player.Player) {
  const twin = yield* Twin;
  const sync = Player.syncOf(player);
  yield* twin.send(`${kind}, nothing new`, Player.syncRequest(sync));
  const later = Player.withProgress(sync);
  yield* twin.send(`${kind}, progress`, Player.syncRequest(later));
  yield* twin.send(`${kind}, again`, Player.syncRequest(later));
  yield* visit(player.username);
});

const everyKind = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const kinds = {
    main: sql`a.account_type = 0`,
    ironman: sql`a.account_type = 1`,
    "ultimate ironman": sql`a.account_type = 2`,
    "hardcore ironman": sql`a.account_type = 3`,
    "group ironman": sql`a.account_type = 4 and a.gim_group_size > 0`,
    "hardcore group ironman": sql`a.account_type = 5`,
    "unranked group ironman": sql`a.account_type = 6`,
    "Hardcore player": sql`a.account_type = ${HARDCORE_MAIN_ACCOUNT_TYPE_ID}`,
    supporter: sql`a.id in (select account_id from supporters)`,
    "clan owner": sql`a.clan_rank = 126`,
    "someone with another name before": sql`
      a.id in (select account_id from name_changes)
    `,
    "someone from before the reported name": sql`a.reported_name is null`,
    "someone without a day": sql`a.totals_day is null`,
  };
  for (const [kind, condition] of Object.entries(kinds)) {
    for (const player of yield* Player.find(condition)) {
      yield* play(kind, player);
    }
  }
});

const PROGRESS = [
  "player_items",
  "player_quests",
  "player_skills",
  "player_diaries",
  "combat_achievement_varps",
  "combat_achievement_tiers",
  "boss_records",
];

const littleKnown = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const player = yield* Player.findWatched;
  const isTheirs = sql`where account_id = ${player.id}`;
  yield* twin.arrange((sql) =>
    Effect.forEach(
      [...PROGRESS, "items", "quests", "skills", "achievement_diary_tiers"],
      (table) =>
        // The new tables don't have all of them.
        sql`select to_regclass(${table}) as found`.pipe(
          Effect.flatMap(([row]) =>
            row?.["found"]
              ? sql`delete from ${sql(table)} ${isTheirs}`
              : Effect.void,
          ),
        ),
    ),
  );
  const sync = Player.syncOf(player);
  const nothing = { items: {}, quests: {}, skills: {}, varps: {}, varbits: {} };
  yield* twin.send(
    "sync, nothing at all",
    Player.syncRequest({
      ...sync,
      ...nothing,
      killCounts: {},
      personalBests: {},
    }),
  );
  yield* twin.send(
    "sync, only loot",
    Player.syncRequest({
      ...sync,
      ...nothing,
      itemDeltas: { 4151: 2, 20997: 1 },
    }),
  );
  yield* twin.send("sync, everything", Player.syncRequest(sync));
  yield* twin.send(
    "sync, without a clan",
    Player.syncRequest({
      ...sync,
      clan: { name: "", rank: -1, icon: -1, title: "" },
    }),
  );
  const { clan: _, ...clanless } = sync;
  yield* twin.send("sync, no word of a clan", Player.syncRequest(clanless));
  yield* visit(player.username);
});

const badInput = Effect.gen(function* () {
  const twin = yield* Twin;
  const { id, ...player } = yield* Player.findQuiet;
  const sync = Player.syncOf({ id, ...player });
  const nobody = Player.accountId("nobody");
  const wrong = { status: 400 };
  const sending = (body: object) => Player.syncRequest({ ...sync, ...body });
  for (const [kind, body] of Object.entries({
    "a long name": { username: "thirteenchars" },
    "a name of markup": { username: "<img=2>" },
    "account number 0": { id: "tlifxqsNyCzxIJnRwtQKuZToQQw=" },
    "items in a list": { items: [] },
    "half a clan": { clan: { name: "The Pax" } },
  })) {
    yield* twin.send(kind, sending(body), wrong);
  }
  for (const [kind, body] of Object.entries({
    "half an XP": { skills: { Attack: 0.5 } },
    "a name with markup": { username: `<img=22>${player.username}` },
    "unknown things": {
      skills: { ...sync.skills, Nonsense: 5 },
      quests: { ...sync.quests, 999_999: 2 },
      items: { ...sync.items, 1: 1 },
    },
    "records of nonsense": {
      killCounts: { ...sync.killCounts, junk: -5, "": 4, half: 0.5 },
      personalBests: ["zulrah"],
    },
    "loot of nonsense": { itemDeltas: { 4151: -4, 20997: 0.5, 1: 9 } },
    "a group size of nonsense": { gimGroupSize: 99 },
    "clan details of nonsense": {
      clan: {
        name: "The Pax",
        rank: 1,
        icon: 1,
        title: "",
        joinedOn: "2026-02-30",
        owner: 5,
      },
    },
  })) {
    yield* twin.send(kind, sending(body));
  }
  yield* twin.send(
    "too large",
    sending({ eventSource: "x".repeat(130 * 1024) }),
    { status: 413 },
  );
  yield* twin.send(
    "too large, records",
    Player.postRequest("/profiles/boss-records", {
      id,
      extra: "x".repeat(33 * 1024),
    }),
    { status: 413 },
  );
  yield* twin.send(
    "default page, someone unknown",
    Player.postRequest("/profiles/set-default-clog-page", {
      id: nobody,
      page: "Nex",
    }),
  );
  yield* twin.send(
    "no drops",
    Player.postRequest("/profiles/activities", { id, activities: [] }),
  );
  yield* twin.send(
    "another activity",
    Player.postRequest("/profiles/activities", {
      id,
      activities: [{ type: "level_up", data: { name: "Attack", level: 99 } }],
    }),
    wrong,
  );
  const encoded = encodeURIComponent(id);
  yield* twin.send(
    "delete, someone unknown",
    { method: "DELETE", path: `/profiles/${nobody}` },
    { status: 404 },
  );
  yield* twin.send(
    "delete, no such activity",
    {
      method: "DELETE",
      path: `/profiles/accounts/${encoded}/activities/00000000-0000-4000-8000-000000000001`,
    },
    { status: 404 },
  );
  yield* twin.send(
    "delete, no activity id",
    { method: "DELETE", path: `/profiles/accounts/${encoded}/activities/x` },
    wrong,
  );
  const upload = (fields: { readonly [name: string]: string | File }) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    return { method: "POST", path: "/profiles/models", body };
  };
  const model = new File(["a model"], "model.ply");
  yield* twin.send("model, old and alone", upload({ accountId: id, model }));
  yield* twin.send("model, unknown", upload({ accountId: nobody, model }), {
    status: 404,
  });
  yield* twin.send("model, missing", upload({ accountId: id }), wrong);
  yield* twin.send(
    "model, empty",
    upload({ accountId: id, model: new File([], "model.glb") }),
    wrong,
  );
  yield* twin.send(
    "model, too large",
    upload({
      accountId: id,
      model: new File(["x".repeat(513 * 1024)], "model.glb"),
    }),
    wrong,
  );
});

/** Banned by an admin, who changes their mind later. */
const banned = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { id } = player;
  const sync = Player.syncOf(player);
  const no = { status: 403 };
  yield* syncBeforeBan(sync);
  yield* twin.arrange(
    (sql) =>
      sql`insert into bans (account_id, username, reason) values (${id}, ${player.username}, 'test')`,
  );
  yield* twin.send("banned, sync", Player.syncRequest(sync), no);
  for (const [path, body] of [
    ["boss-records", { killCounts: { zulrah: 500_000 } }],
    ["activities", { activities: [] }],
    ["set-default-clog-page", { page: "Nex" }],
  ] as const) {
    yield* twin.send(
      `banned, ${path}`,
      Player.postRequest(`/profiles/${path}`, { id, ...body }),
      no,
    );
  }
  yield* twin.arrange((sql) => sql`delete from bans where account_id = ${id}`);
  yield* twin.arrange(
    (sql) => sql`
      update accounts set username = 'archive_00000000', clan_name = null
      where id = ${id}
    `,
  );
  yield* twin.send("no longer banned", Player.syncRequest(sync));
  yield* visit(player.username);
});

/** Each takes the name of the next one, and the files have to go along. */
const nameCircle = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const players = yield* Player.find(sql`a.account_type = 1`, 3);
  const [one, two, three] = players;
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  yield* twin.arrange(
    (sql) => sql`
      update accounts set updated_at = twin.now()
      where id in ${sql.in(players.map(({ id }) => id))}
    `,
  );
  for (const { username } of players) {
    const file = Buffer.from(username);
    yield* twin.putFile(username.toLowerCase(), file, "a/b");
    yield* twin.putFile(`${username.toLowerCase()}-pet`, file, "a/b");
  }
  const take = (kind: string, player: Player.Player, username: string) =>
    twin.send(kind, Player.syncRequest({ ...Player.syncOf(player), username }));
  yield* take("circle, the first", one, two.username);
  yield* take("circle, the second", two, three.username);
  yield* take("circle, the last", three, one.username);
  yield* take("the same name, in capitals", one, two.username.toUpperCase());
  yield* twin.send("sync, a new player with a taken name", {
    ...Player.syncRequest({
      ...Player.syncOf(one),
      id: Player.accountId("twin/new"),
      username: three.username,
    }),
  });
  yield* take("a free name, for who waits too", two, NEW_NAME);
});

export const syncs: Area = {
  "someone makes progress": progress,
  "older plugins": olderPlugins,
  "items picked up": pickedUp,
  "a new profile": newProfile,
  "a profile from a private server": fakeProfile,
  "changed names": names,
  "two at once": together,
  "other sites in trouble": sitesInTrouble,
  "boss records, drops, models and more": otherWrites,
  "refused requests": refused,
  "a full resync": fullResync,
  "players of every kind": everyKind,
  "someone we know little of": littleKnown,
  "bad input": badInput,
  "a ban that ends": banned,
  "names in a circle": nameCircle,
};
