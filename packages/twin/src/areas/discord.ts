import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";

import type { Area } from "../area.ts";
import * as Player from "../player.ts";
import { signLikeDiscord } from "../secrets.ts";
import type { Request } from "../side.ts";
import type { StandIn } from "../sites.ts";
import { Twin } from "../twin.ts";

const CHANNEL = "twin-channel";

const COMMAND = 2;
const AUTOCOMPLETE = 4;
const TEXT = 3;

interface Option {
  readonly name: string;
  readonly value: string;
  readonly focused?: boolean;
}

/** `/watch <group> <name>`, or `/watch <name>` without a group. */
const interaction = (
  type: number,
  [group, name]: readonly [string | null, string],
  options: ReadonlyArray<Option> = [],
) => {
  const command = {
    type: 1,
    name,
    options: options.map((option) => ({ type: TEXT, ...option })),
  };
  return {
    type,
    channel: { id: CHANNEL },
    data: {
      type: 1,
      name: "watch",
      options:
        group === null
          ? [command]
          : [{ type: 2, name: group, options: [command] }],
    },
  };
};

const signed = Effect.fnUntraced(function* (message: object) {
  const twin = yield* Twin;
  const { epochMilliseconds } = yield* twin.now;
  const body = JSON.stringify(message);
  return {
    method: "POST",
    path: "/discord",
    headers: {
      "content-type": "application/json",
      ...signLikeDiscord(body, Math.floor(epochMilliseconds / 1000)),
    },
    body,
  } satisfies Request;
});

const watch = Effect.fnUntraced(function* (
  group: string | null,
  name: string,
  options: { readonly [name: string]: string } = {},
) {
  const twin = yield* Twin;
  const message = interaction(
    COMMAND,
    [group, name],
    Object.entries(options).map(([name, value]) => ({ name, value })),
  );
  yield* twin.send(
    ["watch", group, name].filter(Boolean).join(" "),
    yield* signed(message),
  );
});

type Activity = { readonly type: string; readonly data: object };

/** Not a path of the API: see `worker/apps`. The syncs that lead to this are apart. */
const tellDiscord = Effect.fnUntraced(function* (
  what: string,
  player: Pick<Player.Player, "id" | "username" | "accountType" | "clanName">,
  activities: ReadonlyArray<Activity>,
  calls = 0,
) {
  const twin = yield* Twin;
  const { id, username, accountType, clanName } = player;
  yield* twin.send(
    `news: ${what}`,
    Player.postRequest("/news", {
      accountId: id,
      username,
      accountType,
      clanName,
      activities,
    }),
    { calls },
  );
});

const drop = (value = 1_500_000_000, itemId = 20997): Activity => ({
  type: "valuable_drop",
  data: { itemId, value },
});
const level = (level: number, name = "Attack"): Activity => ({
  type: "level_up",
  data: { name, level },
});
const levels = (count: number) => Array.makeBy(count, (i) => level(99 - i));
const item = (itemId: number): Activity => ({
  type: "new_item_obtained",
  data: { itemId },
});
/** Each on its own, where many items or levels share a card now. */
const drops = (count: number) =>
  Array.makeBy(count, (i) => drop(1_000_000 + i));

/** Of every kind, the first and the last, and one that doesn't exist. */
const EVERYTHING: ReadonlyArray<Activity> = [
  ...["Attack", "Sailing", "Runecraft", "Nonsense"].map((name) =>
    level(99, name),
  ),
  ...[4151, 13322, 25985, 999_999].flatMap((itemId) => [
    { type: "new_item_obtained", data: { itemId } },
    { type: "pet_obtained", data: { itemId, count: 1 } },
    { type: "pet_obtained", data: { itemId, count: 12 } },
    drop(1_000_000 + itemId, itemId),
  ]),
  ...[0, 3, 11, 99].flatMap((areaId) =>
    [0, 3].map((tier) => ({
      type: "achievement_diary_tier_completed",
      data: { areaId, tier },
    })),
  ),
  ...[1, 6, 99].flatMap((tierId) => [
    { type: "combat_achievement_tier_completed", data: { tierId } },
    { type: "combat_achievement_tier_reached", data: { tierId } },
  ]),
  ...[0, 15, 99_999].map((taskIndex) => ({
    type: "combat_achievement_task_completed",
    data: { taskIndex },
  })),
  ...[17, 32, 99_999].map((questId) => ({
    type: "quest_completed",
    data: { questId },
  })),
  ...["Attack", "Overall", "Slayer"].flatMap((name) =>
    [25_000_000, 200_000_000, 4_600_000_000].map((xp) => ({
      type: "xp_milestone",
      data: { name, xp },
    })),
  ),
  ...["zulrah", "vorkath", "chambers of xeric", "nonsense"].map((boss) => ({
    type: "kc_milestone",
    data: { boss, kc: 1500 },
  })),
  { type: "maxed", data: {} },
];

/** In parts, so that each of them stays on its own. Not every channel wants all. */
const tellEverything = (what: string, player: Player.Player) =>
  Effect.forEach(Array.chunksOf(EVERYTHING, 10), (some, i) =>
    tellDiscord(what, player, some, i === 0 ? 1 : 0),
  );

const players = Effect.gen(function* () {
  const player = yield* Player.findQuiet;
  const rsn = player.username;
  yield* watch("player", "list");
  yield* tellDiscord("nobody listens", player, levels(1));
  yield* watch("player", "add", { rsn: rsn.toUpperCase() });
  yield* watch("player", "add", { rsn });
  yield* watch("player", "add", { rsn: "Nobody Here" });
  yield* watch("player", "remove", { rsn: "Nobody Here" });
  yield* watch("player", "list");
  yield* tellDiscord("nothing", player, []);
  yield* tellDiscord("a level", player, levels(1), 1);
  yield* watch("player", "remove", { rsn });
  yield* watch("player", "remove", { rsn });
  yield* watch("player", "list");
  yield* tellDiscord("nobody listens", player, levels(1));
});

const clans = Effect.gen(function* () {
  const player = yield* Player.findWatched;
  const clan = player.clanName ?? "";
  yield* watch("clan", "list");
  yield* tellDiscord("who listened already", player, levels(1));
  yield* watch("clan", "add", { clan });
  yield* watch("clan", "add", { clan: clan.toUpperCase() });
  yield* watch("clan", "add", { clan: "Nobody Here" });
  yield* watch("clan", "list");
  yield* tellDiscord("one more channel", player, levels(1), 2);
  yield* tellDiscord(
    "another clan",
    { ...player, clanName: "Someone" },
    levels(1),
  );
  yield* tellDiscord("no clan", { ...player, clanName: null }, levels(1));
  yield* watch("clan", "remove", { clan });
  yield* watch("clan", "list");
  yield* tellDiscord("one channel less", player, levels(1));
});

/** A player that only the channel of `watch` hears about. */
const findOurs = Effect.gen(function* () {
  const player = yield* Player.findQuiet;
  yield* watch("player", "add", { rsn: player.username });
  return player;
});

const filters = Effect.gen(function* () {
  const player = yield* findOurs;
  const threshold = (activity: string, value: string) =>
    watch("filter", "threshold", { activity, value });
  // Many cards take longer than we wait here, where the clock stands still.
  yield* watch(null, "format", { format: "embeds" });
  yield* watch("filter", "list");
  yield* tellEverything("the default filters", player);
  yield* watch("filter", "block", { activity: "level_up" });
  yield* watch("filter", "block", { activity: "level_up" });
  yield* threshold("valuable_drop", "2m");
  yield* threshold("valuable_drop", "nonsense");
  yield* threshold("valuable_drop", "5000b");
  yield* threshold("maxed", "1");
  yield* threshold("quest_completed", "grandmaster");
  yield* threshold("level_up", "0");
  yield* watch("filter", "list");
  yield* tellDiscord("only levels", player, levels(3));
  yield* tellDiscord("too cheap", player, [drop(1_999_999)]);
  yield* tellDiscord("just enough", player, [drop(2_000_000)], 1);
  yield* tellEverything("everything", player);
  yield* watch("filter", "allow", { activity: "maxed" });
  yield* watch("filter", "allow", { activity: "pet_obtained" });
  yield* watch("filter", "list");
  yield* tellEverything("what is allowed", player);
  yield* watch("filter", "remove", { activity: "maxed", filter: "threshold" });
  yield* watch("filter", "remove", { activity: "maxed", filter: "list" });
  yield* watch("filter", "remove", { activity: "pet_obtained" });
  yield* watch("filter", "remove", {
    activity: "valuable_drop",
    filter: "threshold",
  });
  yield* watch("filter", "list");
  yield* watch("filter", "clear");
  yield* watch("filter", "list");
  yield* tellDiscord("many", player, drops(45), 5);
  const pet = { itemId: 13322 };
  yield* tellDiscord(
    "a pet, and as an item",
    player,
    [
      { type: "new_item_obtained", data: pet },
      { type: "pet_obtained", data: { ...pet, count: 1 } },
    ],
    1,
  );
  yield* watch("filter", "reset");
  yield* watch(null, "format", { format: "cards" });
});

const everyThreshold = Effect.gen(function* () {
  const types = Array.dedupe(EVERYTHING.map(({ type }) => type));
  for (const activity of types) {
    for (const value of ["1", "50", "easy", "100m"]) {
      yield* watch("filter", "threshold", { activity, value });
    }
  }
  yield* watch("filter", "list");
});

/** With everything on: each kind of activity, in both formats. */
const everyActivity = Effect.gen(function* () {
  const player = yield* findOurs;
  yield* watch("filter", "clear");
  for (const format of ["cards", "embeds"]) {
    yield* watch(null, "format", { format });
    for (const some of Array.chunksOf(EVERYTHING, 10)) {
      yield* tellDiscord(format, player, some, 1);
    }
  }
});

const everyPlayer = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const player = yield* findOurs;
  for (const accountType of Array.range(0, 7)) {
    yield* tellDiscord("account type", { ...player, accountType }, [drop()], 1);
  }
  const supporters = yield* Player.find(
    sql`exists (
      select 1 from supporters s where s.account_id = a.id
        and (s.is_early_supporter or s.patreon_tier is not null)
    )`,
    3,
  );
  for (const supporter of supporters) {
    yield* watch("player", "add", { rsn: supporter.username });
    yield* tellDiscord("a supporter", supporter, [drop()], 1);
  }
});

const manyAtOnce = Effect.gen(function* () {
  const player = yield* findOurs;
  yield* tellDiscord("ten", player, drops(10), 1);
  const fourOfEach = [...levels(4), ...Array.makeBy(4, (i) => item(4151 + i))];
  yield* tellDiscord("four of each", player, fourOfEach, 1);
  yield* tellDiscord("eleven", player, drops(11), 2);
  yield* tellDiscord("as many as we post", player, drops(50), 5);
  yield* tellDiscord("too many", player, drops(51));
  yield* tellDiscord("too many small ones", player, [
    ...Array.makeBy(60, () => level(10)),
    drop(),
  ]);
});

const manyOfAKind = Effect.gen(function* () {
  const player = yield* findOurs;
  const items = Array.makeBy(25, (i) => item(4151 + i));
  const mixed = [drop(), ...items, ...levels(24)];
  yield* tellDiscord("eleven levels", player, levels(11), 2);
  yield* tellDiscord("fifty, mixed", player, mixed, 5);
  yield* watch(null, "format", { format: "embeds" });
  yield* tellDiscord("eleven levels, embeds", player, levels(11), 2);
  yield* tellDiscord("fifty, mixed, embeds", player, mixed, 5);
});

/** What real channels chose, for players and clans they really watch. */
const realChannels = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const watched = yield* Player.find(
    sql`exists (
      select 1 from discord_watches w
      join discord_channel_settings using (channel_id)
      where w.target_id = a.id or w.target_id = lower(a.clan_name)
    )`,
    15,
  );
  for (const [i, player] of watched.entries()) {
    const some = EVERYTHING.filter((_, j) => j % 15 === i);
    yield* tellDiscord("real channels", player, [...some, drop()]);
  }
});

/** A model like the plugin made them before: a colored pyramid. */
const makeModel = (height: number) => {
  const header = [
    "ply",
    "format binary_little_endian 1.0",
    "element vertex 4",
    "element face 4",
    "end_header\n",
  ].join("\n");
  const corners = [
    [-60, 0, -60],
    [60, 0, -60],
    [0, 0, 60],
    [0, height, 0],
  ];
  const body = Buffer.alloc(4 * 9 + 4 * 7);
  corners.forEach((corner, i) => {
    corner.forEach((n, axis) => body.writeInt16LE(n, i * 9 + axis * 2));
    body.fill(Buffer.from([60 * i, 200, 255 - 60 * i]), i * 9 + 6, i * 9 + 9);
  });
  const faces = [
    [0, 1, 2],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ];
  faces.forEach((face, i) => {
    body.writeUInt8(3, 36 + i * 7);
    face.forEach((n, j) => body.writeInt16LE(n, 37 + i * 7 + j * 2));
  });
  return Buffer.concat([Buffer.from(header), body]);
};

const models = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* findOurs;
  const put = (model: Uint8Array) =>
    twin.putFile(player.username.toLowerCase(), model, "model/ply");
  yield* put(makeModel(200));
  yield* tellDiscord("their own model", player, levels(2), 1);
  yield* put(makeModel(500));
  yield* tellDiscord("another model", player, levels(2), 1);
  yield* put(Buffer.from("not a model"));
  yield* tellDiscord("a broken model", player, levels(2), 1);
});

const inTrouble = Effect.gen(function* () {
  const twin = yield* Twin;
  const player = yield* findOurs;
  const ok = { body: { id: "1" } };
  const refuse = (status: number, body: unknown) =>
    twin.changeSites({ discord: () => ({ status, body }) });

  yield* refuse(400, { code: 50035, message: "Invalid Form Body" });
  yield* tellDiscord("invalid", player, drops(12), 2);
  yield* refuse(413, "<html>Too large</html>");
  yield* tellDiscord("too large", player, levels(2), 2);
  yield* refuse(401, { code: 0, message: "401: Unauthorized" });
  yield* tellDiscord("another token", player, drops(12), 1);
  yield* refuse(502, "x".repeat(2000));
  yield* tellDiscord("down", player, drops(12), 1);

  const limitOnce = (headers: { readonly [name: string]: string }) =>
    twin.changeSites({
      discord: ({ times }) =>
        times % 2 === 1
          ? { status: 429, headers, body: { retry_after: 1 } }
          : ok,
    });
  yield* limitOnce({ "retry-after": "1" });
  yield* tellDiscord("too often", player, drops(12), 4);
  yield* limitOnce({ "retry-after": "0.3" });
  yield* tellDiscord("too often, a moment", player, levels(2), 2);
  yield* limitOnce({});
  yield* tellDiscord("too often, who knows how long", player, levels(2), 2);
  yield* limitOnce({ "retry-after": "11" });
  yield* tellDiscord("too often, for long", player, drops(12), 1);
  yield* twin.changeSites({
    discord: () => ({ status: 429, headers: { "retry-after": "0.2" } }),
  });
  yield* tellDiscord("too often, again and again", player, drops(12), 2);
  yield* twin.changeSites({ discord: () => ({ ...ok, after: "400 millis" }) });
  yield* tellDiscord("slow", player, drops(12), 2);
});

/** Refuses what it is, for more than a day, and then takes it again. */
const refusedFor = (what: string, stand: StandIn) =>
  Effect.gen(function* () {
    const twin = yield* Twin;
    const player = yield* findOurs;
    yield* twin.changeSites({ discord: stand });
    yield* tellDiscord(what, player, drops(12), 1);
    yield* twin.later("10 hours");
    yield* tellDiscord(`${what}, later`, player, levels(1), 1);
    yield* twin.later("15 hours");
    yield* tellDiscord(`${what}, after a day`, player, levels(1), 1);
    yield* tellDiscord(`${what}, given up`, player, levels(1));
    yield* twin.later("59 minutes");
    yield* tellDiscord(`${what}, given up`, player, levels(1));
    yield* twin.later("2 minutes");
    yield* tellDiscord(`${what}, once an hour`, player, levels(1), 1);
    yield* twin.changeSites({ discord: () => ({ body: { id: "1" } }) });
    yield* tellDiscord(`${what}, given up`, player, levels(1));
    yield* twin.later("1 hour");
    yield* tellDiscord(`${what}, not anymore`, player, drops(12), 2);
    yield* tellDiscord(`${what}, not anymore`, player, levels(1), 1);
  });

const refusing =
  (code: number, status = 403): StandIn =>
  () => ({ status, body: { code, message: "No" } });

const refusingImages: StandIn = (question) =>
  globalThis.Array.isArray(question.body)
    ? refusing(50013)(question)
    : { body: { id: "1" } };

const autocomplete = Effect.gen(function* () {
  const twin = yield* Twin;
  const complete = Effect.fnUntraced(function* (
    group: string,
    name: string,
    options: ReadonlyArray<Option>,
  ) {
    yield* twin.send(
      `autocomplete ${group}`,
      yield* signed(interaction(AUTOCOMPLETE, [group, name], options)),
    );
  });
  for (const value of ["", "a", "the", "%", "_"]) {
    yield* complete("player", "add", [{ name: "rsn", value, focused: true }]);
    yield* complete("clan", "add", [{ name: "clan", value, focused: true }]);
  }
  for (const activity of ["valuable_drop", "quest_completed", "maxed"]) {
    for (const value of ["", "5", "5m", "grand", "nonsense"]) {
      yield* complete("filter", "threshold", [
        { name: "activity", value: activity },
        { name: "value", value, focused: true },
      ]);
    }
  }
});

const notFromDiscord = Effect.gen(function* () {
  const twin = yield* Twin;
  yield* twin.send("ping", yield* signed({ type: 1 }));
  yield* twin.send("of a new type", yield* signed({ type: 6 }), {
    status: 400,
  });
  const request = yield* signed({ type: 1 });
  yield* twin.send(
    "changed on the way",
    { ...request, body: '{"type":2}' },
    { status: 401 },
  );
  yield* twin.send("unsigned", Player.postRequest("/discord", { type: 1 }), {
    status: 401,
  });
  yield* twin.get("someone who comes to look", "/discord");
  const large = " ".repeat(128 * 1024);
  yield* twin.send(
    "too large",
    { method: "POST", path: "/discord", body: large },
    { status: 401 },
  );
  yield* twin.send(
    "too large",
    { method: "POST", path: "/discord", body: `${large} ` },
    { status: 413 },
  );
  // Only for the bot we develop with, and this is the other one.
  const simulated = { rsn: "Example", activities: [drop()] };
  yield* twin.send(
    "simulate",
    Player.postRequest("/simulate/discord", {
      ...simulated,
      channelId: CHANNEL,
    }),
    { status: 403 },
  );
  yield* twin.send(
    "preview a card",
    Player.postRequest("/simulate/discord/card-preview", simulated),
    { status: 403 },
  );
});

const unknownCommands = Effect.gen(function* () {
  yield* watch("nonsense", "add");
  yield* watch("player", "nonsense");
  yield* watch(null, "nonsense");
});

export const discord: Area = {
  "watching players": players,
  "watching clans": clans,
  filters: filters,
  "every threshold": everyThreshold,
  "every activity": everyActivity,
  "all kinds of players": everyPlayer,
  "many at once": manyAtOnce,
  "many of a kind": manyOfAKind,
  "real channels": realChannels,
  models: models,
  "Discord in trouble": inTrouble,
  "a bot that was removed": refusedFor("removed", refusing(50001)),
  "a channel that is gone": refusedFor("gone", refusing(10003, 404)),
  "a bot that may not post": refusedFor("may not post", refusing(50013)),
  "a channel without images": refusedFor("no images", refusingImages),
  autocomplete: autocomplete,
  "not from Discord": notFromDiscord,
  "unknown commands": unknownCommands,
};
