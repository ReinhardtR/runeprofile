import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { placeholderUsername } from "@runeprofile/runescape/usernames";

import {
  ago,
  check,
  dayAgo,
  insertIdle,
  later,
  makeDue,
  open,
  plan,
  queue,
  ranked,
  rowOf,
  runMinute,
  saved,
  switchOn,
} from "../testing/hiscore-checks.ts";
import { accountIdOf } from "../testing/rows.ts";
import { TestLayer, World, sleep } from "../testing/world.ts";

const ALMOST_99 = { Attack: 13_000_000 };
const AT_99 = { Attack: 13_034_431 };
const LEVEL_99 = {
  type: "level_up" as const,
  data: { name: "Attack", level: 99 },
};

describe("a check", () => {
  it.effect("raises XP and kill counts, and keeps the day before", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 3);
      const before = yield* saved("Example");
      world.hiscores = ranked({ Attack: 1_500 }, { Zulrah: 40 });

      assert.deepStrictEqual(yield* check("Example"), {
        gained: 1,
        is_down: false,
      });
      assert.deepStrictEqual(
        world.lookedUp.map(({ name }) => name),
        ["Example"],
      );
      const after = yield* saved("Example");
      assert.deepInclude(after, {
        attack: 1_500,
        mining: 2_000,
        totalsDay: yield* dayAgo(0),
        // It's not a sync.
        updatedAt: before.updatedAt,
        kills: { Zulrah: 40 },
        pluginKills: {},
      });
      assert.deepStrictEqual(
        after.history.map(({ totals }) => totals),
        [[1_000, 2_000]],
      );
      assert.deepInclude(yield* rowOf("Example"), {
        daysUntilNext: 7,
        misses: 0,
        raisedFrom: yield* dayAgo(3),
        isConfirmed: true,
        hasGained: true,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("logs and posts a level when our numbers are recent", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 3, ALMOST_99, { clanName: "The Pax" });
      // There is no telling when they trained a skill we have nothing of.
      world.hiscores = ranked({ ...AT_99, Sailing: 14_000_000 });
      yield* check("Example");

      const { events, clanEvents } = yield* saved("Example");
      assert.deepStrictEqual(events, [LEVEL_99]);
      assert.strictEqual(clanEvents, 1);
      assert.lengthOf((yield* rowOf("Example"))?.activityIds ?? [], 1);
      assert.lengthOf(world.posted, 1);
      assert.deepInclude(world.posted[0], {
        username: "Example",
        clanName: "The Pax",
        activities: [LEVEL_99],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("logs what happened between two weekly checks", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 40, ALMOST_99);
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Example"),
        // Its turn comes just after a week.
        confirmedAt: yield* ago(7.002),
      });
      world.hiscores = ranked(AT_99);
      yield* check("Example");
      assert.deepStrictEqual((yield* saved("Example")).events, [LEVEL_99]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps quiet about old progress, but stores it", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Old", 9, ALMOST_99);
      yield* insert("boss_records", {
        accountId: accountIdOf("Old"),
        killCounts: { zulrah: 90 },
        personalBests: {},
      });
      // The account changed, but not by a sync. Like a name that we granted.
      yield* insertIdle("Renamed", 2, ALMOST_99, {
        totalsDay: yield* dayAgo(25),
      });
      // Only kill counts came in since.
      yield* insertIdle("Killer", 30, ALMOST_99, {
        totalsDay: yield* dayAgo(1),
      });
      world.hiscores = ranked(AT_99, { Zulrah: 505 });

      assert.deepInclude(yield* check("Old", "Renamed", "Killer"), {
        gained: 3,
      });
      for (const name of ["Old", "Renamed", "Killer"]) {
        assert.deepInclude(yield* saved(name), {
          attack: 13_034_431,
          kills: { Zulrah: 505 },
          events: [],
        });
      }
      assert.lengthOf(world.posted, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("waits until tomorrow when kill counts came in today", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* insertIdle("Example", 3, ALMOST_99, {
        totalsDay: yield* dayAgo(0),
      });
      assert.deepInclude(yield* check("Example"), { not_today: 1 });
      assert.lengthOf(world.lookedUp, 0);
      const [row] = yield* sql`select next_check_at::text from hiscore_checks`;
      assert.deepStrictEqual(row, {
        nextCheckAt: `${yield* dayAgo(-1)} 00:00:00`,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts numbers that stayed the same as recent from then on", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9, ALMOST_99);
      world.hiscores = ranked(ALMOST_99);
      assert.deepInclude(yield* check("Example"), { same: 1 });
      assert.strictEqual((yield* saved("Example")).totalsDay, yield* dayAgo(0));
      assert.deepInclude(yield* rowOf("Example"), {
        raisedFrom: null,
        isConfirmed: true,
        hasGained: false,
      });

      yield* later(1);
      world.hiscores = ranked(AT_99);
      yield* check("Example");
      assert.deepStrictEqual((yield* saved("Example")).events, [LEVEL_99]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stores nothing of someone else", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const hidden = placeholderUsername();
      const names = ["Less", "More", "Claimed", "Claimer", hidden];
      for (const name of ["Less", "More", "Claimed", hidden]) {
        yield* insertIdle(name, 30);
      }
      yield* insertIdle("Claimer", 2, {}, { pendingUsername: "Claimed" });
      world.hiscoresOf.set("Less", ranked({ Attack: 5_000, Mining: 1_999 }));
      world.hiscoresOf.set("More", ranked({ Attack: 200_000_000 }));

      assert.deepStrictEqual(yield* check(...names), {
        less_xp: 1,
        too_much_xp: 1,
        name_contested: 2,
        no_name: 1,
        is_down: false,
      });
      assert.deepStrictEqual(
        world.lookedUp.map(({ name }) => name),
        ["Less", "More"],
      );
      for (const name of ["Less", "More", "Claimed"]) {
        assert.deepInclude(yield* saved(name), {
          attack: 1_000,
          totalsDay: yield* dayAgo(30),
        });
        assert.deepInclude(yield* rowOf(name), {
          raisedFrom: null,
          isConfirmed: false,
        });
      }
      // A name can be theirs again without a sync. Opening that page doesn't
      // make it sooner.
      yield* open("Claimed");
      assert.strictEqual((yield* rowOf("Claimed"))?.daysUntilNext, 7);
      assert.deepStrictEqual(yield* queue, ["Claimed", "Claimer"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("goes on with the others when one of them breaks it", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* insertIdle("Broken", 9);
      yield* insertIdle("Example", 9);
      yield* sql`
        alter table player_skills add check (
          account_id <> ${sql.literal(`'${accountIdOf("Broken")}'`)}
          or xp[1] = 1000
        )
      `;
      world.hiscores = ranked({ Attack: 1_100 });
      yield* switchOn();
      yield* makeDue("Broken", "Example");
      const { counts, lines } = yield* runMinute;
      assert.deepInclude(counts, { failed: 1, gained: 1 });
      assert.notInclude(JSON.stringify(lines), "Broken");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("skips who synced in the last day, for a week", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 0.5);
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Example"),
        misses: 5,
      });
      assert.deepInclude(yield* check("Example"), { synced: 1 });
      assert.lengthOf(world.lookedUp, 0);
      assert.deepInclude(yield* rowOf("Example"), {
        daysUntilNext: 7,
        misses: 0,
        isChecked: false,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stores the first kill counts we see, but not as a gain", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 200);
      world.hiscores = ranked({}, { Zulrah: 900 });
      assert.deepInclude(yield* check("Example"), { same: 1 });
      assert.deepInclude(yield* saved("Example"), {
        kills: { Zulrah: 900 },
        events: [],
      });
      assert.deepInclude(yield* rowOf("Example"), {
        // They are gone for too long.
        daysUntilNext: null,
        hasGained: false,
        raisedFrom: yield* dayAgo(200),
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("changes nothing when it fails halfway", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* insertIdle("Example", 3, ALMOST_99);
      world.hiscores = ranked(AT_99);
      // The level is logged after the XP is stored.
      yield* sql`alter table activities rename to activities_off`;
      assert.deepInclude(yield* check("Example"), { failed: 1 });
      yield* sql`alter table activities_off rename to activities`;
      assert.deepInclude(yield* saved("Example"), {
        attack: 13_000_000,
        totalsDay: yield* dayAgo(3),
        history: [],
      });

      assert.deepInclude(yield* check("Example"), { gained: 1 });
      assert.deepStrictEqual((yield* saved("Example")).events, [LEVEL_99]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("posts for one player at a time", () =>
    Effect.gen(function* () {
      const world = yield* World;
      let posting = 0;
      let most = 0;
      world.whilePosting = Effect.gen(function* () {
        most = Math.max(most, ++posting);
        yield* sleep(100);
        posting--;
      });
      world.hiscores = ranked(AT_99);
      const names = ["One", "Two", "Three"];
      for (const name of names) yield* insertIdle(name, 3, ALMOST_99);
      yield* check(...names);
      assert.lengthOf(world.posted, 3);
      assert.strictEqual(most, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("goes on when Discord can't be reached, and names nobody", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.whilePosting = Effect.die(new TypeError("No channel for Example"));
      world.hiscores = ranked(AT_99);
      yield* insertIdle("Example", 3, ALMOST_99);
      yield* switchOn();
      yield* makeDue("Example");
      const { counts, lines } = yield* runMinute;
      assert.deepInclude(counts, { gained: 1 });
      assert.deepStrictEqual(lines[0], [
        "Posting activities failed",
        "TypeError",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't believe right away that a player is gone", () =>
    Effect.gen(function* () {
      yield* insertIdle("Example", 9);
      for (const misses of [1, 2, 3, 4]) {
        yield* check("Example");
        assert.strictEqual((yield* rowOf("Example"))?.misses, misses);
        assert.deepStrictEqual(yield* queue, ["Example"]);
      }
      yield* check("Example");
      assert.strictEqual((yield* rowOf("Example"))?.misses, 5);
      assert.deepStrictEqual(yield* queue, []);
      // Asked again, for someone who opens the page: one try is enough now.
      yield* check("Example");
      assert.deepStrictEqual(yield* queue, []);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("hiscores that are down", () => {
  it.effect("aren't asked anymore, and get a pause", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const names = ["A", "B", "C", "D", "E", "F", "G"];
      for (const name of names) yield* insertIdle(name, 9);
      world.hiscores = "down";
      assert.deepStrictEqual(yield* check(...names), {
        down: 5,
        is_down: true,
      });
      assert.lengthOf(world.lookedUp, 5);
      assert.strictEqual((yield* saved("A")).attack, 1_000);

      world.hiscores = ranked({});
      assert.isUndefined(yield* check(...names));
      assert.lengthOf(world.lookedUp, 5);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("are asked on when they answer now and then", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const names = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
      for (const name of names) {
        yield* insertIdle(name, 9);
        world.hiscoresOf.set(name, "down");
      }
      world.hiscoresOf.set("E", ranked({}));
      assert.deepStrictEqual(yield* check(...names), {
        down: 8,
        same: 1,
        is_down: false,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("are down too when an answer misses a skill", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9);
      world.hiscores = { skills: { Attack: 5_000 } };
      assert.deepInclude(yield* check("Example"), { down: 1 });
      assert.strictEqual((yield* saved("Example")).attack, 1_000);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("the queue", () => {
  it.effect("gives a player one turn", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9);
      world.hiscores = ranked({});
      yield* check("Example");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is off without a speed", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9);
      yield* plan;
      yield* open("Example");
      assert.deepStrictEqual(yield* queue, []);
      yield* makeDue("Example");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 0);
      yield* switchOn("fast");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has supporters, their clan, and who stopped syncing", () =>
    Effect.gen(function* () {
      yield* switchOn();
      const inClan = (clanName: string) => ({ clanName });
      yield* insertIdle("Supporter", 200);
      yield* insertIdle("Early", 200);
      yield* insertIdle("Clan supporter", 2, {}, inClan("The Pax"));
      yield* insertIdle("Member", 200, {}, inClan("the pax"));
      yield* insertIdle("Active member", 0.2, {}, inClan("the pax"));
      yield* insertIdle("Other", 2, {}, inClan("Other"));
      yield* insertIdle("Stopped", 9);
      yield* insertIdle("Forgotten", 91);
      yield* insert("supporters", {
        accountId: accountIdOf("Supporter"),
        patreonTier: "supporter",
      });
      yield* insert("supporters", {
        accountId: accountIdOf("Early"),
        isEarlySupporter: true,
      });
      yield* insert("supporters", {
        accountId: accountIdOf("Clan supporter"),
        hasFreeClanPerks: true,
      });
      yield* plan;
      assert.deepStrictEqual(yield* queue, [
        "Clan supporter",
        "Early",
        "Member",
        "Stopped",
        "Supporter",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives who was given up on another turn after a sync", () =>
    Effect.gen(function* () {
      yield* switchOn();
      yield* insertIdle("Synced", 9);
      yield* insertIdle("Silent", 9);
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Synced"),
        checkedAt: yield* ago(20),
        misses: 5,
      });
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Silent"),
        checkedAt: yield* ago(1),
        misses: 5,
      });
      yield* plan;
      assert.deepStrictEqual(yield* queue, ["Synced"]);
      assert.strictEqual((yield* rowOf("Synced"))?.misses, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has whose page is opened, at most once a day", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* switchOn();
      yield* insertIdle("Old", 200);
      yield* insertIdle("Fresh", 0.2);
      yield* open("OLD");
      yield* open("Fresh");
      assert.deepStrictEqual(yield* queue, ["Old"]);

      world.hiscores = ranked({});
      yield* runMinute;
      yield* open("Old");
      assert.deepStrictEqual(yield* queue, []);
      yield* later(1);
      yield* open("Old");
      assert.deepStrictEqual(yield* queue, ["Old"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives all tries again when they synced since", () =>
    Effect.gen(function* () {
      yield* switchOn();
      yield* insertIdle("Synced", 200);
      yield* insertIdle("Silent", 200);
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Synced"),
        checkedAt: yield* ago(300),
        misses: 5,
      });
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Silent"),
        checkedAt: yield* ago(100),
        misses: 5,
      });
      yield* open("Synced");
      yield* open("Silent");
      assert.strictEqual((yield* rowOf("Synced"))?.misses, 0);
      assert.strictEqual((yield* rowOf("Silent"))?.misses, 5);
    }).pipe(Effect.provide(TestLayer)),
  );
});
