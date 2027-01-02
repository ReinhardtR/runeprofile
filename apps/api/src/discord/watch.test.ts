import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { Postgres, insert } from "@runeprofile/database/testing";
import { PASS_EVERYTHING_FILTERS } from "@runeprofile/runescape/activity-filters";

import { accountIdOf, insertMember } from "../testing/rows.ts";
import * as Watch from "./watch.ts";

const CHANNEL = "a-channel";
const FAILED = "An unknown error occurred.";

const setUp = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const watch = yield* Watch.make;

  /** As in `watch("player add", { rsn: "Alice" })`. */
  const say = (
    command: string,
    options: Watch.WatchCommand["options"] = {},
  ) => {
    const [name = "", group = ""] = command.split(" ").toReversed();
    return watch.replyTo({ group, name, channel: CHANNEL, options });
  };

  const settings = Effect.map(
    sql<{ readonly settings: unknown }>`
      select settings from discord_channel_settings
    `,
    ([row]) => row?.settings,
  );
  const watches = Effect.map(
    sql<{ readonly watch: string }>`
      select concat_ws(' ', channel_id, target_type, target_id) as watch
      from discord_watches order by watch
    `,
    (rows) => rows.map(({ watch }) => watch),
  );
  return { say, suggest: watch.suggest, settings, watches };
});

const onOwnDatabase = Effect.provide(Postgres.layer);

describe("watching players", () => {
  it.effect("starts and stops", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      const { say, watches } = yield* setUp;

      const empty = "Your player watch list is empty.";
      assert.strictEqual(yield* say("player list"), empty);
      assert.strictEqual(
        yield* say("player add", { rsn: "ALICE" }),
        "Added player watch for: ALICE",
      );
      assert.strictEqual(
        yield* say("player add", { rsn: "Alice" }),
        "Already watching player: Alice",
      );
      yield* say("player add", { rsn: "bob" });
      assert.strictEqual(
        yield* say("player list"),
        "You're watching the following players:\nAlice, Bob",
      );
      assert.deepStrictEqual(yield* watches, [
        `a-channel player ${accountIdOf("Alice")}`,
        `a-channel player ${accountIdOf("Bob")}`,
      ]);

      assert.strictEqual(
        yield* say("player remove", { rsn: "alice" }),
        "Removed player watch for: alice",
      );
      yield* say("player remove", { rsn: "bob" });
      assert.strictEqual(yield* say("player list"), empty);
    }).pipe(onOwnDatabase),
  );

  it.effect("needs a player with a profile", () =>
    Effect.gen(function* () {
      const { say } = yield* setUp;
      for (const command of ["player add", "player remove"]) {
        assert.strictEqual(
          yield* say(command, { rsn: "Nobody" }),
          "Account not found.",
        );
      }
    }).pipe(onOwnDatabase),
  );

  it.effect("can't list someone who deleted their profile", () =>
    Effect.gen(function* () {
      yield* insert("discord_watches", {
        id: "1",
        channelId: CHANNEL,
        targetType: "player",
        targetId: accountIdOf("Gone"),
      });
      const { say } = yield* setUp;
      assert.strictEqual(yield* say("player list"), FAILED);
    }).pipe(onOwnDatabase),
  );
});

it.effect("watching clans starts and stops, in upper and lower case", () =>
  Effect.gen(function* () {
    const { say, watches } = yield* setUp;
    const empty = "Your clan watch list is empty.";
    assert.strictEqual(yield* say("clan list"), empty);
    assert.strictEqual(
      yield* say("clan add", { clan: "The Pax" }),
      "Added clan watch for: The Pax",
    );
    assert.strictEqual(
      yield* say("clan add", { clan: "THE PAX" }),
      "Already watching clan: THE PAX",
    );
    assert.deepStrictEqual(yield* watches, ["a-channel clan the pax"]);
    assert.strictEqual(
      yield* say("clan list"),
      "You're watching the following clans:\nthe pax",
    );
    assert.strictEqual(
      yield* say("clan remove", { clan: "the PAX" }),
      "Removed clan watch for: the PAX",
    );
    assert.strictEqual(yield* say("clan list"), empty);
  }).pipe(onOwnDatabase),
);

describe("the format", () => {
  it.effect("keeps every change of commands at the same moment", () =>
    Effect.gen(function* () {
      const { say, settings } = yield* setUp;
      const activities = ["maxed", "level_up", "quest_completed"];
      yield* Effect.forEach(
        activities,
        (activity) => say("filter block", { activity }),
        { concurrency: "unbounded" },
      );
      const list = yield* say("filter list");
      for (const label of ["Maxed", "Level", "Quest"]) {
        assert.include(list, label);
      }
      assert.isDefined(yield* settings);
    }).pipe(onOwnDatabase),
  );

  it.effect("changes without the filters", () =>
    Effect.gen(function* () {
      const { say, settings } = yield* setUp;
      yield* say("filter block", { activity: "maxed" });
      const before = yield* settings;
      assert.nestedPropertyVal(before, "filters.types.0", "maxed");

      assert.strictEqual(
        yield* say("format", { format: "embeds" }),
        "Activities in this channel are now sent as embeds.",
      );
      assert.deepStrictEqual(yield* settings, {
        ...(before as object),
        format: "embeds",
      });
      assert.strictEqual(
        yield* say("format", { format: "cards" }),
        "Activities in this channel are now sent as image cards.",
      );
      assert.deepStrictEqual(yield* settings, before);
    }).pipe(onOwnDatabase),
  );

  it.effect("stays whatever happens to the filters", () =>
    Effect.gen(function* () {
      const { say, settings } = yield* setUp;
      yield* say("format", { format: "embeds" });
      yield* say("filter clear");
      assert.deepStrictEqual(yield* settings, {
        version: 2,
        filters: PASS_EVERYTHING_FILTERS,
        format: "embeds",
      });
      yield* say("filter block", { activity: "maxed" });
      yield* say("filter reset");
      assert.deepStrictEqual(yield* settings, { version: 2, format: "embeds" });
    }).pipe(onOwnDatabase),
  );

  it.effect("leaves a channel on the default filters", () =>
    Effect.gen(function* () {
      const { say, settings } = yield* setUp;
      yield* say("format", { format: "embeds" });
      assert.deepStrictEqual(yield* settings, { version: 2, format: "embeds" });
      assert.include(
        yield* say("filter list"),
        "This channel uses the default filters.",
      );
      yield* say("format", { format: "cards" });
      assert.isUndefined(yield* settings);
    }).pipe(onOwnDatabase),
  );
});

describe("filters", () => {
  it.effect("can be listed", () =>
    Effect.gen(function* () {
      const { say } = yield* setUp;
      assert.strictEqual(
        yield* say("filter list"),
        [
          "This channel uses the default filters.",
          "",
          "**Activity Filters**",
          "",
          "📊 **Thresholds:**",
          "- Level Up — minimum level 50",
          "- Quest Completed — minimum Experienced",
          "- Combat Achievement Task — minimum Master",
          "",
          "*All activity types except blocked ones will be sent, subject to thresholds.*",
        ].join("\n"),
      );
      yield* say("filter clear");
      assert.strictEqual(
        yield* say("filter list"),
        "No activity filters set for this channel. All activity types will be sent.",
      );
      yield* say("filter allow", { activity: "maxed" });
      assert.strictEqual(
        yield* say("filter list"),
        "**Activity Filters**\n\n✅ **Allowed:**\n- Maxed\n\n*Only allowed activity types will be sent.*",
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("say what they did to the list", () =>
    Effect.gen(function* () {
      const { say } = yield* setUp;
      yield* say("filter block", { activity: "level_up" });
      assert.strictEqual(
        yield* say("filter allow", { activity: "maxed" }),
        "Added allow filter for: Maxed\n\nThis channel now uses an allow list — removed 1 block filter.",
      );
      assert.strictEqual(
        yield* say("filter remove", { activity: "maxed", filter: "list" }),
        "Removed the allow/block filter for: Maxed\n\nNo allowed activity types left — this channel now receives every type again.",
      );
      assert.strictEqual(
        yield* say("filter remove", { activity: "maxed" }),
        "No matching filter found for: Maxed",
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("can have a threshold", () =>
    Effect.gen(function* () {
      const { say } = yield* setUp;
      const set = (activity: string, value: string) =>
        say("filter threshold", { activity, value });
      assert.strictEqual(
        yield* set("level_up", "70"),
        "Set Level Up threshold to **level 70** — only activities at or above this will be sent.",
      );
      assert.include(yield* set("level_up", "nope"), `Couldn't read "nope"`);
      assert.include(
        yield* set("level_up", "5000"),
        "Threshold for Level Up must be between",
      );
      assert.strictEqual(
        yield* set("maxed", "5"),
        "Maxed doesn't support a threshold.",
      );
      assert.strictEqual(
        yield* say("filter remove", {
          activity: "level_up",
          filter: "threshold",
        }),
        "Removed the threshold for: Level Up",
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("are forgotten when they are reset", () =>
    Effect.gen(function* () {
      const { say, settings } = yield* setUp;
      yield* say("filter clear");
      assert.isDefined(yield* settings);
      assert.include(
        yield* say("filter reset"),
        "Reset to the default filters.",
      );
      assert.isUndefined(yield* settings);
    }).pipe(onOwnDatabase),
  );
});

describe("a command we don't know", () => {
  it.effect("still has a reply", () =>
    Effect.gen(function* () {
      const { say } = yield* setUp;
      assert.strictEqual(yield* say("nope add"), "Unknown sub group");
      assert.strictEqual(
        yield* say("player nope"),
        "Unknown player subcommand",
      );
      assert.strictEqual(yield* say("nope"), "Unknown subcommand");
      assert.strictEqual(yield* say("toString"), "Unknown subcommand");
      assert.strictEqual(yield* say("player add"), FAILED);
    }).pipe(onOwnDatabase),
  );
});

describe("suggestions", () => {
  const valuesOf = (choices: ReadonlyArray<Watch.Suggestion> | undefined) =>
    choices?.map(({ value }) => value);

  it.effect("are players and clans that start like it", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("a_b");
      yield* insertMember("Bob", { clanName: "Other" });
      yield* insertMember("Abused");
      yield* insert("bans", {
        accountId: accountIdOf("Abused"),
        username: "Abused",
        reason: "A test",
      });
      const { suggest } = yield* setUp;
      const players = (typed: string) =>
        Effect.map(suggest("rsn", typed, {}), valuesOf);
      assert.deepStrictEqual(yield* players("A"), ["a_b", "Alice"]);
      assert.deepStrictEqual(yield* players("a_"), ["a_b"]);
      assert.deepStrictEqual(yield* players("%"), []);
      assert.deepStrictEqual(yield* players("b"), ["Bob"]);
      assert.isUndefined(yield* players(""));
      assert.deepStrictEqual(valuesOf(yield* suggest("clan", "the", {})), [
        "The Pax",
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("read no more players than they show", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        insert into accounts (id, username, account_type)
        select 'id' || n, chr(97 + n % 26) || n, 0 from generate_series(1, 2600) n
      `;
      yield* sql`analyze accounts`;
      const { suggest } = yield* setUp;

      const [players] = yield* sql.withTransaction(
        Effect.gen(function* () {
          assert.lengthOf((yield* suggest("rsn", "m", {})) ?? [], 10);
          return yield* sql`
            select (seq_tup_read + idx_tup_fetch)::int as read
            from pg_stat_xact_user_tables where relname = 'accounts'
          `;
        }),
      );
      assert.deepStrictEqual(players, { read: 10 });
    }).pipe(onOwnDatabase),
  );

  it.effect("are values for the activity", () =>
    Effect.gen(function* () {
      const { suggest } = yield* setUp;
      const choices = yield* suggest("value", "3m", {
        activity: "valuable_drop",
      });
      assert.strictEqual(valuesOf(choices)?.[0], "3000000");
      assert.isUndefined(yield* suggest("value", "3", { activity: "maxed" }));
      assert.isUndefined(yield* suggest("value", "3", {}));
    }).pipe(onOwnDatabase),
  );
});
