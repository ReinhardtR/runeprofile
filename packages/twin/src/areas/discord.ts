import { Effect } from "effect";

import type { Area } from "../Area.ts";
import * as Player from "../Player.ts";
import type { Request } from "../Side.ts";
import { Twin } from "../Twin.ts";
import { signLikeDiscord } from "../secrets.ts";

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

/** Someone a channel can start to hear about, and what they do next. */
const findSomeone = Effect.gen(function* () {
  const player = yield* Player.findWatched;
  const sync = Player.syncOf(player);
  return { player, sync, progress: Player.withProgress(sync) };
});

const players = Effect.gen(function* () {
  const twin = yield* Twin;
  const { player, sync, progress } = yield* findSomeone;
  const rsn = player.username;
  yield* watch("player", "list");
  yield* watch("player", "add", { rsn: rsn.toUpperCase() });
  yield* watch("player", "add", { rsn });
  yield* watch("player", "add", { rsn: "Nobody Here" });
  yield* watch("player", "list");
  yield* twin.send("sync, nothing new", Player.send(sync));
  yield* twin.send("sync, progress", Player.send(progress));
  yield* watch("player", "remove", { rsn });
  yield* watch("player", "remove", { rsn });
  yield* watch("player", "list");
});

const clans = Effect.gen(function* () {
  const twin = yield* Twin;
  const { player, sync, progress } = yield* findSomeone;
  const clan = player.clanName ?? "";
  yield* watch("clan", "add", { clan });
  yield* watch("clan", "add", { clan: clan.toUpperCase() });
  yield* watch("clan", "list");
  yield* watch(null, "format", { format: "embeds" });
  yield* twin.send("sync, nothing new", Player.send(sync));
  yield* twin.send("sync, progress as embeds", Player.send(progress));
  yield* watch("clan", "remove", { clan });
  yield* watch("clan", "list");
});

const filters = Effect.gen(function* () {
  const twin = yield* Twin;
  const { player, sync, progress } = yield* findSomeone;
  yield* watch("player", "add", { rsn: player.username });
  yield* watch("filter", "list");
  yield* watch("filter", "block", { activity: "level_up" });
  yield* watch("filter", "threshold", {
    activity: "valuable_drop",
    value: "2m",
  });
  yield* watch("filter", "threshold", {
    activity: "valuable_drop",
    value: "nonsense",
  });
  yield* watch("filter", "list");
  yield* twin.send("sync, nothing new", Player.send(sync));
  yield* twin.send("sync, progress", Player.send(progress));
  const drop = (value: number) =>
    Player.post("/profiles/activities", {
      id: player.id,
      activities: [{ type: "valuable_drop", data: { itemId: 4151, value } }],
    });
  yield* twin.send("drop, too small", drop(1_999_999));
  yield* twin.send("drop", drop(2_000_000));
  yield* watch("filter", "allow", { activity: "maxed" });
  yield* watch("filter", "remove", { activity: "maxed" });
  yield* watch("filter", "clear");
  yield* watch("filter", "reset");
  yield* watch("filter", "list");
});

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
  yield* complete("filter", "threshold", [
    { name: "activity", value: "valuable_drop" },
    { name: "value", value: "5", focused: true },
  ]);
});

const notFromDiscord = Effect.gen(function* () {
  const twin = yield* Twin;
  yield* twin.send("ping", yield* signed({ type: 1 }));
  const request = yield* signed({ type: 1 });
  yield* twin.send(
    "changed on the way",
    { ...request, body: '{"type":2}' },
    { status: 401 },
  );
  yield* twin.send("unsigned", Player.post("/discord", { type: 1 }), {
    status: 401,
  });
});

export const discord: Area = {
  "watching players": players,
  "watching clans": clans,
  filters: filters,
  autocomplete: autocomplete,
  "not from Discord": notFromDiscord,
};
