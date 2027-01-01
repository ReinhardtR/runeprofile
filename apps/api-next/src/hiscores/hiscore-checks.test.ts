import { assert, describe, it } from "@effect/vitest";
import { Array, Clock, type Duration, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";
import { placeholderUsername } from "@runeprofile/runescape/usernames";

import { BossRecords } from "../boss-records/boss-records.ts";
import { Names } from "../names/names.ts";
import { Players } from "../players/players.ts";
import {
  insertCompetition,
  insertCompetitor,
} from "../testing/competitions.ts";
import {
  ago,
  checkNow,
  checkRowOf,
  dayAgo,
  insertIdle,
  letDaysPass,
  makeDue,
  openProfile,
  planChecks,
  ranked,
  runMinute,
  runMinuteIn,
  savedPlayer,
  turnChecksOn,
  waitUntilSecond,
  whoHasATurn,
  whoIsOnHold,
} from "../testing/hiscore-checks.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertClan, insertLook } from "../testing/rows.ts";
import { TestLayer, World, sleep, sync, whenAsked } from "../testing/world.ts";
import { SOMEONE_ELSE } from "./hiscore-checks-sql.ts";
import { PAUSE_KEY } from "./hiscore-checks.ts";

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
      const before = yield* savedPlayer("Example");
      world.hiscores = ranked({ Attack: 1_500 }, { Zulrah: 40 });

      assert.deepStrictEqual(yield* checkNow("Example"), {
        gained: 1,
        is_down: false,
      });
      assert.deepStrictEqual(
        world.lookedUp.map(({ name }) => name),
        ["Example"],
      );
      const after = yield* savedPlayer("Example");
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
      assert.deepInclude(yield* checkRowOf("Example"), {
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
      yield* checkNow("Example");

      const { events, clanEvents } = yield* savedPlayer("Example");
      assert.deepStrictEqual(events, [LEVEL_99]);
      assert.strictEqual(clanEvents, 1);
      assert.lengthOf((yield* checkRowOf("Example"))?.activityIds ?? [], 1);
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
      yield* insertIdle("Example", 40, ALMOST_99, {
        totalsDay: yield* dayAgo(7),
      });
      yield* insert("hiscore_checks", {
        accountId: accountIdOf("Example"),
        // Its turn comes just after a week.
        checkedAt: yield* ago(7.002),
        confirmedAt: yield* ago(7.002),
      });
      world.hiscores = ranked(AT_99);
      yield* checkNow("Example");
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, [
        LEVEL_99,
      ]);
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

      assert.deepInclude(yield* checkNow("Old", "Renamed", "Killer"), {
        gained: 3,
      });
      for (const name of ["Old", "Renamed", "Killer"]) {
        assert.deepInclude(yield* savedPlayer(name), {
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
      assert.deepInclude(yield* checkNow("Example"), { not_today: 1 });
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
      assert.deepInclude(yield* checkNow("Example"), { same: 1 });
      assert.strictEqual(
        (yield* savedPlayer("Example")).totalsDay,
        yield* dayAgo(0),
      );
      assert.deepInclude(yield* checkRowOf("Example"), {
        raisedFrom: null,
        isConfirmed: true,
        hasGained: false,
      });

      yield* letDaysPass(1);
      world.hiscores = ranked(AT_99);
      yield* checkNow("Example");
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, [
        LEVEL_99,
      ]);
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

      assert.deepStrictEqual(yield* checkNow(...names), {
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
        assert.deepInclude(yield* savedPlayer(name), {
          attack: 1_000,
          totalsDay: yield* dayAgo(30),
        });
        assert.deepInclude(yield* checkRowOf(name), {
          raisedFrom: null,
          isConfirmed: false,
        });
      }
      // A name can be theirs again without a sync. Opening that page doesn't
      // make it sooner.
      yield* openProfile("Claimed");
      assert.strictEqual((yield* checkRowOf("Claimed"))?.daysUntilNext, 7);
      assert.deepStrictEqual(yield* whoHasATurn, ["Claimed", "Claimer"]);
      assert.deepStrictEqual(yield* whoIsOnHold, ["Less", "More"]);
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
      yield* turnChecksOn();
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
      assert.deepInclude(yield* checkNow("Example"), { synced: 1 });
      assert.lengthOf(world.lookedUp, 0);
      assert.deepInclude(yield* checkRowOf("Example"), {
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
      assert.deepInclude(yield* checkNow("Example"), { same: 1 });
      assert.deepInclude(yield* savedPlayer("Example"), {
        kills: { Zulrah: 900 },
        events: [],
      });
      assert.deepInclude(yield* checkRowOf("Example"), {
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
      assert.deepInclude(yield* checkNow("Example"), { failed: 1 });
      yield* sql`alter table activities_off rename to activities`;
      assert.deepInclude(yield* savedPlayer("Example"), {
        attack: 13_000_000,
        totalsDay: yield* dayAgo(3),
        history: [],
      });

      assert.deepInclude(yield* checkNow("Example"), { gained: 1 });
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, [
        LEVEL_99,
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("stores nothing when kill counts came in meanwhile", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const bossRecords = yield* BossRecords;
      yield* insertIdle("Example", 3, ALMOST_99);
      world.hiscores = ranked(AT_99, { Zulrah: 900 });
      yield* whenAsked(
        asRequest(
          bossRecords.report(accountIdOf("Example"), {
            killCounts: { zulrah: 7 },
            personalBests: {},
          }),
        ),
      );
      assert.deepInclude(yield* checkNow("Example"), { not_today: 1 });
      assert.deepInclude(yield* savedPlayer("Example"), {
        attack: 13_000_000,
        kills: { Zulrah: 7 },
      });
      assert.deepStrictEqual(yield* whoHasATurn, ["Example"]);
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
      yield* checkNow(...names);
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
      yield* turnChecksOn();
      yield* makeDue("Example");
      const { counts, lines } = yield* runMinute;
      assert.deepInclude(counts, { gained: 1 });
      assert.deepStrictEqual(lines[0], [
        "Posting activities failed",
        "TypeError",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  describe("is no news from longer than 8 days ago", () => {
    /** Reached 99 while nobody knew, 20 days after their last sync. */
    const start = Effect.fnUntraced(function* (columns = {}) {
      const world = yield* World;
      yield* insertIdle("Example", 20, ALMOST_99, columns);
      world.hiscoresOf.set("Example", ranked(AT_99));
      return world;
    });
    const isNoNews = Effect.gen(function* () {
      const world = yield* World;
      assert.deepInclude(yield* checkNow("Example"), { gained: 1 });
      assert.lengthOf(world.posted, 0);
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, []);
    });
    const example = { id: accountIdOf("Example"), username: "Example" };
    const reportKills = BossRecords.use((bossRecords) =>
      asRequest(
        bossRecords.report(example.id, {
          killCounts: { zulrah: 7 },
          personalBests: {},
        }),
      ),
    );

    it.effect("after a loading game and new kills", () =>
      Effect.gen(function* () {
        yield* start();
        yield* sync({ ...example, skills: { Attack: 0 } });
        yield* reportKills;
        yield* letDaysPass(2);
        yield* isNoNews;
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("after a check without numbers and new kills", () =>
      Effect.gen(function* () {
        const world = yield* start();
        world.hiscoresOf.set("Example", null);
        yield* checkNow("Example");
        yield* reportKills;
        yield* letDaysPass(2);
        world.hiscoresOf.set("Example", ranked(AT_99));
        yield* isNoNews;
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("after they get the name they waited for", () =>
      Effect.gen(function* () {
        yield* start({
          username: "Old Example",
          pendingUsername: "Example",
          // Kill counts, that came later than the XP.
          totalsDay: yield* dayAgo(0),
        });
        const names = yield* Names;
        yield* names.sweepStaleClaims;
        yield* letDaysPass(2);
        yield* isNoNews;
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("after they choose a page of their log", () =>
      Effect.gen(function* () {
        yield* start({ totalsDay: yield* dayAgo(0) });
        const players = yield* Players;
        yield* players.setDefaultClogPage(example.id, "Zulrah");
        yield* letDaysPass(2);
        yield* isNoNews;
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("but is when a check since knew their XP", () =>
      Effect.gen(function* () {
        const world = yield* start();
        world.hiscoresOf.set("Example", ranked(ALMOST_99));
        yield* checkNow("Example");
        yield* letDaysPass(2);
        world.hiscoresOf.set("Example", ranked(AT_99));
        yield* checkNow("Example");
        assert.lengthOf(world.posted, 1);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("but is when a sync since had it", () =>
      Effect.gen(function* () {
        const world = yield* start();
        yield* sync({ ...example, skills: { Attack: 0 } });
        yield* sync({ ...example, skills: ALMOST_99 });
        yield* letDaysPass(2);
        yield* checkNow("Example");
        assert.lengthOf(world.posted, 1);
      }).pipe(Effect.provide(TestLayer)),
    );
  });

  describe("still posts what it stored", () => {
    /** One reaches 99, and telling Discord takes most of the minute. */
    const start = Effect.gen(function* () {
      const world = yield* World;
      for (const name of ["One", "Two", "Three"]) {
        yield* insertIdle(name, 3, ALMOST_99);
      }
      world.hiscoresOf.set("One", ranked(AT_99));
      world.whilePosting = Effect.sleep("40 seconds");
      yield* turnChecksOn("3");
      yield* makeDue("One", "Two", "Three");
      return world;
    });
    /** Runs a minute in which the database refuses these changes of turns. */
    const runWithout = Effect.fnUntraced(function* (changes: string) {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`
        create function refuse() returns trigger language plpgsql
        as $$ begin raise exception 'gone'; end $$
      `;
      yield* sql`
        create trigger refuse before update on hiscore_checks for each row
        when (${sql.literal(changes)}) execute function refuse()
      `;
      return yield* runMinute;
    });

    it.effect("when the next one can't be picked", () =>
      Effect.gen(function* () {
        const world = yield* start;
        const { counts, lines } = yield* runWithout(
          "old.next_check_at = timestamp '2020-01-01 00:00:01'",
        );
        assert.lengthOf(world.posted, 1);
        assert.deepInclude(counts, { gained: 1 });
        assert.deepInclude(lines, ["Picking players failed", "UnknownError"]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("when their own next turn can't be saved", () =>
      Effect.gen(function* () {
        const world = yield* start;
        const { counts } = yield* runWithout("new.gained_at is not null");
        assert.lengthOf(world.posted, 1);
        assert.deepInclude(counts, { failed: 1, not_found: 2 });
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("when someone who isn't asked about breaks it", () =>
      Effect.gen(function* () {
        const world = yield* start;
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          update accounts set username = ${placeholderUsername()}
          where username = 'Two'
        `;
        const { counts } = yield* runWithout("new.next_check_at is null");
        assert.lengthOf(world.posted, 1);
        assert.deepInclude(counts, { gained: 1, failed: 1, not_found: 1 });
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("when KV doesn't take how the hiscores are doing", () =>
      Effect.gen(function* () {
        const world = yield* start;
        world.hiscoresOf.set("Three", "down");
        const set = world.kv.set.bind(world.kv);
        world.kv.set = (key, value) => {
          if (key === PAUSE_KEY) throw new Error("KV is down");
          return set(key, value);
        };
        const { counts } = yield* runMinute;
        assert.lengthOf(world.posted, 1);
        assert.deepInclude(counts, { gained: 1, down: 1 });
      }).pipe(Effect.provide(TestLayer)),
    );
  });

  it.effect("doesn't believe right away that a player is gone", () =>
    Effect.gen(function* () {
      yield* insertIdle("Example", 9);
      for (const misses of [1, 2, 3, 4]) {
        yield* checkNow("Example");
        assert.strictEqual((yield* checkRowOf("Example"))?.misses, misses);
        assert.deepStrictEqual(yield* whoHasATurn, ["Example"]);
      }
      yield* checkNow("Example");
      assert.strictEqual((yield* checkRowOf("Example"))?.misses, 5);
      assert.deepStrictEqual(yield* whoHasATurn, []);
      // Asked again, for someone who opens the page: one try is enough now.
      yield* checkNow("Example");
      assert.deepStrictEqual(yield* whoHasATurn, []);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("a skill that they didn't have", () => {
  const start = Effect.gen(function* () {
    const world = yield* World;
    yield* sync({ skills: { Attack: 1_000, Mining: 0 } });
    yield* letDaysPass(3);
    return world;
  });

  it.effect("is news when the plugin said so", () =>
    Effect.gen(function* () {
      const world = yield* start;
      world.hiscores = ranked({ Attack: 1_000, Mining: 13_034_431 });
      assert.deepInclude(yield* checkNow("Me"), { gained: 1 });
      assert.deepStrictEqual((yield* savedPlayer("Me")).events, [
        { type: "level_up", data: { name: "Mining", level: 99 } },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("isn't when we never heard of it", () =>
    Effect.gen(function* () {
      const world = yield* start;
      // More than anyone gains in three days, but nobody says they did.
      world.hiscores = ranked({ Attack: 1_000, Sailing: 60_000_000 });
      assert.deepInclude(yield* checkNow("Me"), { same: 1 });
      const { events, xp } = yield* savedPlayer("Me");
      assert.deepStrictEqual(events, []);
      assert.include(xp, 60_000_000);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("can have more XP than anyone gets in that time", () =>
    Effect.gen(function* () {
      const world = yield* start;
      world.hiscores = ranked({ Attack: 1_000, Mining: 60_000_000 });
      assert.deepInclude(yield* checkNow("Me"), { too_much_xp: 1 });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("a sync while the game is loading", () => {
  const LOADING = { skills: { Attack: 0, Mining: 0 } };

  it.effect("doesn't make old numbers recent", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* sync({ skills: ALMOST_99 });
      yield* letDaysPass(60);
      yield* sync({ ...LOADING, killCounts: { zulrah: 600 } });
      assert.deepInclude(yield* savedPlayer("Me"), {
        totalsDay: yield* dayAgo(60),
        // The next sync has them again.
        kills: { Zulrah: 5 },
      });
      yield* letDaysPass(2);
      // Too much for two days, but not for two months.
      world.hiscores = ranked({ Attack: 100_000_000 });
      assert.deepInclude(yield* checkNow("Me"), { gained: 1 });
      assert.deepInclude(yield* savedPlayer("Me"), {
        attack: 100_000_000,
        events: [],
      });
      assert.lengthOf(world.posted, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't end the wait for a sync", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* sync({ skills: { Attack: 1_000, Mining: 2_000 } });
      yield* letDaysPass(10);
      world.hiscores = ranked({ Attack: 5_000, Mining: 10 });
      assert.deepInclude(yield* checkNow("Me"), { less_xp: 1 });

      yield* sync(LOADING);
      assert.deepStrictEqual(yield* whoIsOnHold, ["Me"]);
      yield* letDaysPass(10);
      yield* planChecks;
      assert.deepStrictEqual(yield* whoHasATurn, []);

      yield* sync({ skills: { Attack: 1_000, Mining: 2_000 } });
      assert.deepStrictEqual(yield* whoIsOnHold, []);
      yield* letDaysPass(10);
      yield* planChecks;
      assert.deepStrictEqual(yield* whoHasATurn, ["Me"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says nothing about who they are when it's the only one", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* sync(LOADING);
      yield* letDaysPass(3);
      world.hiscores = ranked({ Attack: 200_000_000, Mining: 90_000_000 });
      assert.deepInclude(yield* checkNow("Me"), { same: 1 });
      assert.deepInclude(yield* savedPlayer("Me"), {
        attack: 200_000_000,
        events: [],
      });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("hiscores that are down", () => {
  const start = Effect.fnUntraced(function* (count: number) {
    const world = yield* World;
    const names = Array.makeBy(count, (i) => `P${i + 10}`);
    yield* Effect.forEach(names, (name) => insertIdle(name, 9));
    yield* makeDue(...names);
    world.hiscores = "down";
    return world;
  });

  it.effect("aren't asked anymore, and get a pause of 2 minutes", () =>
    Effect.gen(function* () {
      const world = yield* start(20);
      yield* turnChecksOn();
      yield* waitUntilSecond(0);
      assert.deepStrictEqual((yield* runMinute).counts, {
        down: 5,
        is_down: true,
      });
      assert.lengthOf(world.lookedUp, 5);
      assert.strictEqual((yield* savedPlayer("P10")).attack, 1_000);

      yield* waitUntilSecond(0);
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 5);
      // Still down, so the next one takes twice as long.
      yield* waitUntilSecond(0);
      yield* waitUntilSecond(0);
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 10);
      yield* TestClock.adjust("3 minutes");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 10);

      world.hiscores = ranked({});
      yield* TestClock.adjust("2 minutes");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 20);
      assert.isFalse(world.kv.has(PAUSE_KEY));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("are found out by two runs together", () =>
    Effect.gen(function* () {
      const world = yield* start(20);
      yield* turnChecksOn("3");
      yield* waitUntilSecond(0);
      assert.deepInclude((yield* runMinute).counts, {
        down: 3,
        is_down: false,
      });
      yield* waitUntilSecond(0);
      assert.deepInclude((yield* runMinute).counts, {
        down: 2,
        is_down: true,
      });
      assert.lengthOf(world.lookedUp, 5);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("get no pause after four, also when there was nobody else", () =>
    Effect.gen(function* () {
      const world = yield* start(8);
      yield* turnChecksOn("4");
      yield* waitUntilSecond(0);
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 4);
      world.hiscores = ranked({});
      yield* waitUntilSecond(0);
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 8);
      assert.isFalse(world.kv.has(PAUSE_KEY));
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
      assert.deepStrictEqual(yield* checkNow(...names), {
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
      assert.deepInclude(yield* checkNow("Example"), { down: 1 });
      assert.strictEqual((yield* savedPlayer("Example")).attack, 1_000);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("a minute", () => {
  const run = Effect.fnUntraced(function* (
    second: number,
    step: Duration.Input = "100 millis",
    perMinute = "10",
  ) {
    const world = yield* World;
    yield* turnChecksOn(perMinute);
    yield* waitUntilSecond(second);
    const start = yield* Clock.currentTimeMillis;
    world.lookedUp.length = 0;
    yield* runMinuteIn(step);
    return world.lookedUp.map(({ at }) => (at - start) / 1_000);
  });
  const start = Effect.fnUntraced(function* (count: number) {
    const world = yield* World;
    world.hiscores = ranked({});
    const names = Array.makeBy(count, (i) => `P${i + 100}`);
    yield* Effect.forEach(names, (name) => insertIdle(name, 9));
    yield* makeDue(...names);
  });

  it.effect("has its players spread over it", () =>
    Effect.gen(function* () {
      yield* start(10);
      const seconds = yield* run(0);
      assert.lengthOf(seconds, 10);
      const waits = seconds.slice(1).map((at, i) => at - (seconds[i] ?? 0));
      assert.isAbove(Math.min(...waits), 3);
      assert.isBelow(Math.max(...waits), 6);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "has all of them when the cron is early or late",
    () =>
      Effect.gen(function* () {
        yield* start(50);
        for (const second of [0, -3, 12, 2, 25]) {
          const seconds = yield* run(second);
          assert.lengthOf(seconds, 10, `from second ${second}`);
          // The next one has to know how it went.
          assert.isBelow(second + (seconds.at(-1) ?? 60), 60);
        }
      }).pipe(Effect.provide(TestLayer)),
    60_000,
  );

  it.effect(
    "has 240 players at most",
    () =>
      Effect.gen(function* () {
        yield* start(245);
        // The database has a turn every 188 ms, so it needs time between them.
        const seconds = yield* run(0, "25 millis", "1000");
        assert.lengthOf(seconds, 240);
      }).pipe(Effect.provide(TestLayer)),
    60_000,
  );
});

describe("the queue", () => {
  it.effect("gives a player one turn", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9);
      world.hiscores = ranked({});
      yield* checkNow("Example");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps one turn in four from who is in a competition", () =>
    Effect.gen(function* () {
      const world = yield* World;
      world.hiscores = ranked({});
      const id = yield* insertCompetition(yield* insertClan());
      const competitors = Array.makeBy(20, (i) => `C${i + 100}`);
      yield* Effect.forEach(competitors, (name) =>
        insertCompetitor(id, name, [[1], [1]], {
          hasProfile: false,
          nextCheckAt: "2026-01-01",
        }),
      );
      const others = ["P1", "P2", "P3", "P4"];
      yield* Effect.forEach(others, (name) => insertIdle(name, 9));
      yield* makeDue(...others);
      yield* turnChecksOn("12");
      const kindsAsked = Effect.gen(function* () {
        world.lookedUp.length = 0;
        yield* runMinute;
        return world.lookedUp.map(({ name }) => name.charAt(0)).join("");
      });
      assert.strictEqual(yield* kindsAsked, "CCCPCCCPCCCP");
      // The one who is left has the only turn that isn't for the competition.
      assert.strictEqual(yield* kindsAsked, "CCCPCCCCCCCC");
      assert.strictEqual(yield* kindsAsked, "");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is off without a speed", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 9);
      yield* planChecks;
      yield* openProfile("Example");
      assert.deepStrictEqual(yield* whoHasATurn, []);
      yield* makeDue("Example");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 0);
      yield* turnChecksOn("fast");
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has supporters, their clan, and who stopped syncing", () =>
    Effect.gen(function* () {
      yield* turnChecksOn();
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
      // With a Patreon that is for the page of their clan, or for another one.
      for (const [name, patreonUserId] of [
        ["Payer", "u1"],
        ["Not payer", "u2"],
      ] as const) {
        yield* insertIdle(name, 2, {}, inClan(`Clan of ${name}`));
        yield* insertIdle(`Of ${name}`, 2, {}, inClan(`Clan of ${name}`));
        yield* insert("supporters", {
          accountId: accountIdOf(name),
          patreonUserId,
          patreonTier: "clan",
        });
      }
      yield* insertLook("Payer", {
        clanName: "Clan of Payer",
        patreonUserId: "u1",
      });
      yield* planChecks;
      assert.deepStrictEqual(yield* whoHasATurn, [
        "Clan supporter",
        "Early",
        "Member",
        "Not payer",
        "Of Payer",
        "Payer",
        "Stopped",
        "Supporter",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("ends 90 days after a sync, also for who just stopped", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertIdle("Example", 89.9);
      yield* planChecks;
      const row = yield* checkRowOf("Example");
      assert.isAtMost(row?.daysUntilNext ?? 90, 0.1);

      world.hiscores = ranked({});
      yield* insertIdle("Other", 65);
      yield* checkNow("Other");
      assert.strictEqual((yield* checkRowOf("Other"))?.daysUntilNext, null);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't change by checks before a turn", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      world.hiscores = ranked({});
      yield* insertIdle("Example", 10);
      yield* insert("supporters", {
        accountId: accountIdOf("Example"),
        patreonTier: "supporter",
      });
      yield* checkNow("Example");
      assert.strictEqual((yield* checkRowOf("Example"))?.daysUntilNext, 7);
      for (const daysUntilNext of [5, 3, 1]) {
        yield* letDaysPass(1);
        yield* planChecks;
        assert.isBelow((yield* checkRowOf("Example"))?.daysUntilNext ?? 9, 1);
        yield* checkNow("Example");
        yield* letDaysPass(1);
        yield* openProfile("Example");
        yield* runMinute;
        assert.strictEqual(
          (yield* checkRowOf("Example"))?.daysUntilNext,
          daysUntilNext,
        );
      }
      // Its turn, and there was still nothing.
      yield* letDaysPass(1);
      yield* checkNow("Example");
      assert.strictEqual((yield* checkRowOf("Example"))?.daysUntilNext, 14);
      assert.lengthOf(world.lookedUp, 8);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has nobody with numbers of someone else, but for a visitor", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertIdle("Example", 10);
      yield* insert("supporters", {
        accountId: accountIdOf("Example"),
        patreonTier: "supporter",
      });
      world.hiscores = ranked({ Mining: 1 });
      yield* checkNow("Example");
      for (const days of [1, 1, 1]) {
        yield* letDaysPass(days);
        yield* planChecks;
        yield* runMinute;
      }
      assert.lengthOf(world.lookedUp, 1);
      // Also when they look like themselves again, or when there is no answer.
      for (const hiscores of [
        "down",
        null,
        ranked({ Attack: 1_100 }),
      ] as const) {
        world.hiscores = hiscores;
        yield* letDaysPass(1);
        yield* openProfile("Example");
        yield* planChecks;
        yield* runMinute;
        assert.deepStrictEqual(yield* whoIsOnHold, ["Example"]);
        assert.strictEqual(
          (yield* checkRowOf("Example"))?.misses,
          SOMEONE_ELSE,
        );
      }
      assert.lengthOf(world.lookedUp, 4);
      assert.strictEqual((yield* savedPlayer("Example")).attack, 1_100);
    }).pipe(Effect.provide(TestLayer)),
  );

  describe("after numbers of someone else", () => {
    const start = Effect.gen(function* () {
      const world = yield* World;
      yield* insertIdle("Example", 10);
      world.hiscoresOf.set("Example", ranked({ Mining: 1 }));
      yield* checkNow("Example");
      yield* letDaysPass(1);
      return world;
    });
    const syncExample = (skills: { readonly [name: string]: number }) =>
      sync({ id: accountIdOf("Example"), username: "Example", skills });

    it.effect("a page gives one turn a day, whatever comes of it", () =>
      Effect.gen(function* () {
        const world = yield* start;
        for (const hiscores of ["down", null] as const) {
          world.hiscoresOf.set("Example", hiscores);
          world.lookedUp.length = 0;
          yield* letDaysPass(1);
          yield* Effect.repeat(
            Effect.andThen(openProfile("Example"), runMinute),
            {
              times: 2,
            },
          );
          assert.lengthOf(world.lookedUp, 1);
        }
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("a page doesn't go before who waited longer", () =>
      Effect.gen(function* () {
        const world = yield* start;
        yield* insertIdle("Other", 10);
        yield* turnChecksOn("1");
        yield* makeDue("Other");
        yield* openProfile("Example");
        yield* runMinute;
        assert.strictEqual(world.lookedUp.at(-1)?.name, "Other");
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("a run that stopped halfway doesn't end the wait", () =>
      Effect.gen(function* () {
        yield* start;
        const sql = yield* SqlClient.SqlClient;
        yield* openProfile("Example");
        // Someone took the turn, and never came back.
        yield* sql`update hiscore_checks set next_check_at = now()`;
        yield* turnChecksOn();
        yield* runMinute;
        assert.deepStrictEqual(yield* whoIsOnHold, ["Example"]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("a sync during the turn of a visitor ends the wait", () =>
      Effect.gen(function* () {
        const world = yield* start;
        yield* openProfile("Example");
        world.hiscoresOf.set("Example", "down");
        yield* whenAsked(syncExample({ Attack: 1_500, Mining: 2_000 }));
        yield* runMinute;
        assert.deepStrictEqual(yield* whoIsOnHold, []);
        assert.strictEqual((yield* checkRowOf("Example"))?.misses, 0);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("a loading game before or during it doesn't", () =>
      Effect.gen(function* () {
        yield* start;
        const loading = syncExample({ Attack: 0 });
        yield* openProfile("Example");
        yield* loading;
        yield* runMinute;
        assert.deepStrictEqual(yield* whoIsOnHold, ["Example"]);

        yield* letDaysPass(2);
        yield* openProfile("Example");
        yield* whenAsked(loading);
        yield* runMinute;
        assert.deepStrictEqual(yield* whoIsOnHold, ["Example"]);
      }).pipe(Effect.provide(TestLayer)),
    );

    it.effect("the same numbers are no news when they pass later", () =>
      Effect.gen(function* () {
        const world = yield* World;
        const all = (xp: number) => ({
          Attack: xp,
          Mining: xp,
          Cooking: xp,
          Fishing: xp,
        });
        yield* insertIdle("Example", 2, all(1_000));
        world.hiscores = ranked(all(13_100_000));
        assert.deepInclude(yield* checkNow("Example"), { too_much_xp: 1 });
        yield* letDaysPass(4);
        yield* openProfile("Example");
        assert.deepInclude((yield* runMinute).counts, { gained: 1 });
        assert.deepStrictEqual((yield* savedPlayer("Example")).events, []);
        assert.lengthOf(world.posted, 0);
      }).pipe(Effect.provide(TestLayer)),
    );
  });

  it.effect("isn't held for who synced before the turn of a visitor", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertIdle("Example", 10);
      world.hiscores = ranked({ Mining: 1 });
      yield* checkNow("Example");
      yield* letDaysPass(1);
      yield* openProfile("Example");
      yield* sync({ id: accountIdOf("Example"), username: "Example" });
      yield* letDaysPass(2);
      yield* runMinute;
      assert.lengthOf(world.lookedUp, 1);
      assert.deepStrictEqual(yield* whoIsOnHold, []);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("tries a supporter who isn't found each day", () =>
    Effect.gen(function* () {
      yield* turnChecksOn();
      yield* insertIdle("Example", 10);
      yield* insert("supporters", {
        accountId: accountIdOf("Example"),
        patreonTier: "supporter",
      });
      yield* Effect.repeat(checkNow("Example"), { times: 4 });
      assert.deepStrictEqual(yield* whoIsOnHold, ["Example"]);
      yield* letDaysPass(1);
      yield* planChecks;
      assert.deepStrictEqual(yield* whoHasATurn, ["Example"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives who was given up on another turn after a sync", () =>
    Effect.gen(function* () {
      yield* turnChecksOn();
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
      yield* planChecks;
      assert.deepStrictEqual(yield* whoHasATurn, ["Synced"]);
      assert.strictEqual((yield* checkRowOf("Synced"))?.misses, 0);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has whose page is opened, at most once a day", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertIdle("Old", 200);
      yield* insertIdle("Fresh", 0.2);
      yield* openProfile("OLD");
      yield* openProfile("Fresh");
      assert.deepStrictEqual(yield* whoHasATurn, ["Old"]);

      world.hiscores = ranked({});
      yield* runMinute;
      yield* openProfile("Old");
      assert.deepStrictEqual(yield* whoHasATurn, []);
      yield* letDaysPass(1);
      yield* openProfile("Old");
      assert.deepStrictEqual(yield* whoHasATurn, ["Old"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives all tries again when they synced since", () =>
    Effect.gen(function* () {
      yield* turnChecksOn();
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
      yield* openProfile("Synced");
      yield* openProfile("Silent");
      assert.strictEqual((yield* checkRowOf("Synced"))?.misses, 0);
      assert.strictEqual((yield* checkRowOf("Silent"))?.misses, 5);
    }).pipe(Effect.provide(TestLayer)),
  );
});
