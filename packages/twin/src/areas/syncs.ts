import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { FormData } from "miniflare";

import { getLevelXpThreshold } from "@runeprofile/runescape";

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
  yield* twin.send("sync, nothing new", Player.send(sync));
  yield* twin.send("sync, again", Player.send(sync));
  const later = Player.withProgress(sync);
  yield* twin.send("sync, progress", Player.send(later));
  yield* visit(player.username);

  yield* twin.later("25 hours");
  yield* twin.send(
    "sync, the next day",
    Player.send({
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
  yield* twin.send("sync, older", Player.send(Player.inOlderFormat(sync)));
  yield* twin.send("sync, older", Player.send(Player.inOlderFormat(later)));
  yield* visit(player.username);
  yield* twin.send("sync, oldest", Player.send(Player.inOldestFormat(later)));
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
    Player.send({ ...sync, items: {}, itemDeltas: { [item]: 3, 4151: 1 } }),
  );
  yield* twin.send(
    "sync, a pet",
    Player.send({ ...sync, items: { ...sync.items, [pet]: 1 } }),
  );
  yield* twin.send(
    "sync, the pet again",
    Player.send({ ...sync, items: {}, itemDeltas: { [pet]: 1 } }),
  );
  yield* visit(player.username);
});

const newProfile = Effect.gen(function* () {
  const twin = yield* Twin;
  const sync = yield* newPlayer;
  yield* twin.send("sync, new", Player.send(sync));
  yield* visit(NEW_NAME);
  yield* twin.send("sync, progress", Player.send(Player.withProgress(sync)));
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
  const fake = Player.send({
    ...sync,
    skills: Object.fromEntries(
      Object.keys(sync.skills).map((skill) => [skill, at99]),
    ),
  });
  yield* twin.change({ hiscores: DOWN });
  yield* twin.send("fake, hiscores down", fake, { status: 500 });
  yield* twin.change({ hiscores: NOT_FOUND });
  for (const time of ["first", "second", "third", "fourth"]) {
    yield* twin.send(`fake, the ${time} time`, fake, { status: 403 });
    yield* twin.later("3 days");
  }
  yield* twin.send("fake, banned", Player.send(sync), { status: 403 });
});

const names = Effect.gen(function* () {
  const twin = yield* Twin;
  const sql = yield* SqlClient.SqlClient;
  const [one, two, three] = yield* Player.find(sql`a.account_type = 0`, 3);
  if (!one || !two || !three) return yield* Effect.die("Too few players");
  yield* twin.putFile(one.username.toLowerCase(), Buffer.from("one"), "a/b");
  yield* twin.putFile(two.username.toLowerCase(), Buffer.from("two"), "a/b");
  const sync = (player: Player.Player, username: string) =>
    Player.send({ ...Player.syncOf(player), username });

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

  yield* twin.change({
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
    Player.send(sync),
    Player.send(sync),
  ]);
  yield* twin.sendTogether("the same sync twice", player.id, [
    Player.send(later),
    Player.send(later),
  ]);
  yield* visit(player.username);
  yield* twin.sendTogether("a sync and a drop", player.id, [
    Player.send(Player.withProgress(later)),
    Player.post("/profiles/activities", {
      id: player.id,
      activities: [
        { type: "valuable_drop", data: { itemId: 20997, value: 1.5e9 } },
      ],
    }),
  ]);
  yield* visit(player.username);
});

const sitesInTrouble = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  const { killCounts: _, ...sync } = Player.syncOf(player);
  yield* twin.arrange(
    (sql) =>
      sql`update boss_records set kill_counts = '{}' where account_id = ${player.id}`,
  );
  yield* twin.change({ hiscores: DOWN });
  yield* twin.send("hiscores down", Player.send(sync));
  yield* twin.send("hiscores down, again", Player.send(sync));
  yield* twin.later("1 hour");
  yield* twin.change({ hiscores: NOT_FOUND });
  yield* twin.send("hiscores, not ranked", Player.send(sync));
  yield* twin.later("1 hour");
  yield* twin.change({
    hiscores: Player.onHiscores(sync.skills, { Zulrah: 1234, Vorkath: 7 }),
  });
  yield* twin.send("hiscores back", Player.send(sync));
  yield* twin.change({
    hiscores: Player.onHiscores(sync.skills, { Zulrah: 1500, Vorkath: 8 }),
  });
  yield* twin.send("hiscores, a milestone", Player.send(sync));

  const drop = Player.post("/profiles/activities", {
    id: player.id,
    activities: [
      { type: "valuable_drop", data: { itemId: 20997, value: 1.5e9 } },
    ],
  });
  const ok = { body: { id: "1" } };
  yield* twin.change({
    discord: () => ({ status: 403, body: { code: 50013, message: "No" } }),
  });
  yield* twin.send("discord refuses", drop, { calls: 1 });
  yield* twin.change({
    discord: () => ({ status: 404, body: { code: 10003, message: "Gone" } }),
  });
  yield* twin.send("discord, no channel", drop, { calls: 1 });
  yield* twin.later("25 hours");
  yield* twin.send("discord, still no channel", drop, { calls: 1 });
  yield* twin.send("discord, given up", drop);
  yield* twin.later("2 hours");
  yield* twin.change({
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
  yield* twin.change({ discord: () => ({ ...ok, after: "300 millis" }) });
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
    Player.post("/profiles/boss-records", {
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
    Player.post("/profiles/activities", {
      id,
      activities: [drop(20997, 1.5e9), drop(4151, 1_600_000)],
    }),
  );
  yield* twin.send(
    "default page",
    Player.post("/profiles/set-default-clog-page", { id, page: "Zulrah" }),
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

const refused = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findQuiet;
  const sync = Player.syncOf(player);
  const wrong = { status: 400 };
  yield* twin.send("no body", Player.send({}), wrong);
  yield* twin.send("short id", Player.send({ ...sync, id: "short" }), wrong);
  yield* twin.send(
    "too much xp",
    Player.send({ ...sync, skills: { Attack: 200_000_001 } }),
    wrong,
  );
  yield* twin.send(
    "someone unknown",
    Player.post("/profiles/boss-records", { id: Player.accountId("nobody") }),
    { status: 404 },
  );
  yield* twin.arrange(
    (sql) =>
      sql`insert into bans (account_id, username, reason) values (${player.id}, ${player.username}, 'test')`,
  );
  yield* twin.send("banned", Player.send(sync), { status: 403 });
});

const fullResync = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* Player.findWatched;
  yield* twin.arrange(
    (sql) =>
      sql`update accounts set force_resync = true, force_resync_items = true where id = ${player.id}`,
  );
  const sync = Player.withProgress(Player.syncOf(player));
  yield* twin.send("sync, all of it", Player.send(sync));
  yield* visit(player.username);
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
};
