import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import {
  advance,
  applyRoster,
  inHours,
  insertCompetition,
  insertCompetitor,
  insertPlanned,
  rankingOf,
  readRanking,
  syncAs,
} from "../testing/competitions.ts";
import { ranked, runMinute, turnChecksOn } from "../testing/hiscore-checks.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { TestLayer, World } from "../testing/world.ts";

describe("a sync", () => {
  it.effect("counts in every competition that someone is in", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* syncAs("Alice", 1_000);
      const attack = yield* insertPlanned(clanId);
      const both = yield* insertPlanned(clanId, {
        metrics: ["Mining", "Attack"],
      });
      const zulrah = yield* insertPlanned(clanId, { metrics: ["Zulrah"] });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* syncAs("Alice", 1_100);
      yield* TestClock.adjust("2 hours");
      yield* syncAs("Alice", 1_500, {
        skills: { Attack: 1_500, Mining: 60 },
        killCounts: { zulrah: 12 },
      });
      assert.deepStrictEqual(yield* rankingOf(attack), ["1 Alice 400"]);
      assert.deepStrictEqual(yield* rankingOf(both), ["1 Alice 410"]);
      assert.deepStrictEqual(yield* rankingOf(zulrah), ["1 Alice 7"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts nothing of what was gained before the start", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* syncAs("Alice", 1_000);
      const id = yield* insertPlanned(clanId);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      // Their plugin says so within the first minutes.
      yield* TestClock.adjust("40 seconds");
      yield* syncAs("Alice", 9_000);
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice 0"]);
      yield* TestClock.adjust("1 hour");
      yield* syncAs("Alice", 9_001);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 1"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts up to five minutes after the end, and only the first", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      const id = yield* insertCompetition(clanId, { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]]);
      yield* insertCompetitor(id, "Bob", [[1_000], [1_500]]);
      yield* TestClock.adjust("61 minutes");
      yield* syncAs("Alice", 3_000);
      yield* TestClock.adjust("2 minutes");
      yield* syncAs("Alice", 4_000);
      yield* TestClock.adjust("3 minutes");
      yield* syncAs("Bob", 9_000);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Alice 2000",
        "2 Bob 500",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says nothing while the game is loading", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertPlanned(clanId);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* syncAs("Alice", 0, { skills: { Attack: 0, Mining: 0 } });
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?"]);
      yield* TestClock.adjust("1 minute");
      yield* syncAs("Alice", 1_000);
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice 0"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("links a profile to who was there by name", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "new_name", [[500], [700]], {
        hasProfile: false,
        startSource: "hiscores",
      });
      yield* applyRoster(clanId, ["new_name"]);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 new_name 200"]);
      yield* syncAs("New name", 1_000);
      const { players } = yield* readRanking(id);
      assert.deepInclude(players[0], { username: "New name", gained: 500 });
      assert.isNotNull(players[0]?.profile);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("goes on after a name change, also when a list has both", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* syncAs("Alice", 1_000);
      const id = yield* insertPlanned(clanId);
      yield* applyRoster(clanId, ["Alice"]);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* syncAs("Alice", 1_200);
      // A list knows the new name before we do.
      yield* TestClock.adjust("1 day");
      yield* applyRoster(clanId, ["Malice"]);
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice 0", "- Malice ?"]);
      yield* syncAs("Alice", 1_500, { username: "Malice" });
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Malice 300"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives back what was of a name that someone only tried", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "Alice", [[1_000], [1_500]]);
      yield* insertCompetitor(id, "Rival", [[1_000], [41_000]], {
        hasProfile: false,
        countsFrom: yield* inHours(-1),
      });
      yield* applyRoster(clanId, ["Alice", "Rival"]);
      yield* syncAs("Alice", 1_600, { username: "Rival" });
      yield* syncAs("Alice", 1_700, { username: "Rival" });
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Rival 700"]);
      yield* syncAs("Alice", 1_800);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Rival 40000",
        "2 Alice 800",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps someone out who was taken out by either name", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "Alice", [[1], [5]]);
      yield* insertCompetitor(id, "Malice", [[1], [5]], {
        hasProfile: false,
        isExcluded: true,
        countsFrom: yield* inHours(-1),
      });
      yield* syncAs("Alice", 1_500, { username: "Malice" });
      assert.deepStrictEqual(yield* rankingOf(id), []);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't remove who was there from the same list", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["Alice", "No profile"]);
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "Alice", [[1_000], [1_500]]);
      yield* insertCompetitor(id, "No profile", [[1_000], [9_000]], {
        hasProfile: false,
      });
      // Anyone can send any name.
      yield* syncAs("Alice", 1_600, { username: "No profile" });
      yield* syncAs("Alice", 1_600);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 No profile 8000",
        "2 Alice 600",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("changes nothing once it's settled, or not begun", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const now = "2027-01-01";
      for (const columns of [{ settledAt: now }, { starts: 1 }]) {
        const id = yield* insertCompetition(clanId, columns);
        yield* insertCompetitor(id, "Alice", [[1], [5]]);
      }
      yield* syncAs("Alice", 1_500);
      const rows = yield* sql`select distinct totals from competition_players`;
      assert.deepStrictEqual(rows, [{ totals: [5] }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is answered when the competitions can't be changed", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`alter table competition_players rename to gone`;
      assert.deepInclude(yield* syncAs("Alice", 1_000), { created: true });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("an answer of the hiscores", () => {
  it.effect("isn't for who has the name that someone had before", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["Alice"]);
      yield* insertMember("Malice");
      const before = yield* insertCompetition(clanId);
      yield* insertCompetitor(before, "Alice", [[1_000], [1_000]], {
        accountId: accountIdOf("Malice"),
        nextCheckAt: "2026-01-01",
      });
      const after = yield* insertCompetition(clanId);
      yield* insertCompetitor(after, "Alice", [[1_000], [1_200]], {
        hasProfile: false,
      });
      world.hiscoresOf.set("Malice", ranked({ Attack: 50_000 }));
      yield* runMinute;
      assert.deepStrictEqual(yield* rankingOf(before), ["1 Malice 49000"]);
      assert.deepStrictEqual(yield* rankingOf(after), ["1 Alice 200"]);
      const [left] = yield* sql`
        select count(*)::int as due from competition_players
        where next_check_at is not null
      `;
      assert.deepStrictEqual(left, { due: 0 });
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("someone who deletes their profile", () => {
  it.effect("is there by name for as long as they're on the list", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "Alice", [[1], [5]]);
      yield* applyRoster(clanId, ["Alice"]);
      yield* sql`delete from accounts where id = ${accountIdOf("Alice")}`;
      const { players } = yield* readRanking(id);
      assert.deepInclude(players[0], { username: "Alice", profile: null });
    }).pipe(Effect.provide(TestLayer)),
  );
});
