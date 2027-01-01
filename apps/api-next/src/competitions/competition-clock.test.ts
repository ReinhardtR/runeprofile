import { assert, describe, it } from "@effect/vitest";
import { Array, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";
import { placeholderUsername } from "@runeprofile/runescape/usernames";

import {
  advance,
  applyRoster,
  insertCompetition,
  insertCompetitor,
  rankingOf,
  readRanking,
  runJobs,
  syncAs,
} from "../testing/competitions.ts";
import { insertIdle, ranked, turnChecksOn } from "../testing/hiscore-checks.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import {
  TestLayer,
  World,
  makeSlow,
  sleep,
  whenAsked,
} from "../testing/world.ts";

const IN_CLAN = { clanName: "The Pax", clanRank: 1 };

const attack = (xp: number) => ranked({ Attack: xp });

const statusOf = (id: number) =>
  Effect.map(readRanking(id), ({ status }) => status);

const namesLookedUp = Effect.map(World, ({ lookedUp }) =>
  lookedUp.map(({ name }) => name),
);

const ban = (name: string) =>
  insert("bans", {
    accountId: accountIdOf(name),
    username: name,
    reason: "other",
  });

const hours = (times: number) =>
  Effect.repeat(Effect.andThen(TestClock.adjust("1 hour"), runJobs), {
    times: times - 1,
  });

describe("the start", () => {
  it.effect("takes everyone on the last list, without who is hidden", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Old name", { pendingUsername: "New_name" });
      // In the clan by their profile, but not on the list.
      yield* insertMember("Bob");
      yield* insertMember("Shy", { clanName: null });
      yield* insertMember("Elsewhere", { clanName: "Other" });
      yield* insertMember("Banned");
      yield* ban("Banned");
      yield* applyRoster(clanId, [
        "Alice",
        "New name",
        "Old name",
        "No profile",
        "Shy",
        "Elsewhere",
        "Banned",
      ]);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), []);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* sql<{ readonly username: string }>`
        select username from competition_players order by username
      `;
      assert.deepStrictEqual(
        rows.map(({ username }) => username),
        ["Alice", "New name", "No profile"],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("hides who doesn't share their clan, also with odd gaps", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("-Shy_", { clanName: null });
      yield* applyRoster(clanId, ["Alice", "-shy_", "-Late_"]);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["- -Late_ ?", "- Alice ?"]);
      yield* insertMember("-Late_", { clanName: null });
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("takes who has a profile when the clan has no list", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Shy", { clanName: null });
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("happens once when the cron runs twice at the same time", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["Alice", "Bob"]);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* makeSlow("competition_players");
      yield* Effect.all([advance, Effect.andThen(sleep(100), advance)], {
        concurrency: "unbounded",
      });
      assert.lengthOf(yield* rankingOf(id), 2);
      assert.deepStrictEqual(yield* sql`select stage from competitions`, [
        { stage: "running" },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("happens a minute later when the cron stops halfway", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      const other = yield* insertClan(null, "Other");
      yield* applyRoster(clanId, ["Alice", "Bob"]);
      yield* applyRoster(other, ["Carol"]);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      const theirs = yield* insertCompetition(other, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* sql`
        create function stop() returns trigger language plpgsql
        as $$ begin raise exception 'stopped'; end $$
      `;
      yield* sql`
        create trigger stop before insert on competition_players
        for each row when (new.username = 'Bob') execute function stop()
      `;
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), []);
      // The others don't wait for it.
      assert.deepStrictEqual(yield* rankingOf(theirs), ["- Carol ?"]);
      yield* sql`drop trigger stop on competition_players`;
      yield* TestClock.adjust("1 minute");
      yield* advance;
      assert.lengthOf(yield* rankingOf(id), 2);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("works for a clan of 500", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      const names = Array.makeBy(500, (i) => `Player ${1_000 + i}`);
      yield* Effect.forEach(
        names.slice(0, 200),
        (name) => insertIdle(name, 3, { Attack: 1_000 }, IN_CLAN),
        { discard: true },
      );
      yield* applyRoster(clanId, names);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      const { total, unknown } = yield* readRanking(id);
      assert.deepStrictEqual([total, unknown], [500, 300]);
      const due = yield* sql<{ readonly total: number }>`
        select count(*)::int as total from competition_players
        where next_check_at is not null
      `;
      assert.deepStrictEqual(due, [{ total: 500 }]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks the hiscores what everyone has, by name if needed", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertIdle("Alice", 3, { Attack: 1_000 }, IN_CLAN);
      yield* applyRoster(clanId, ["Alice", "No profile"]);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), [
        "- Alice 0",
        "- No profile ?",
      ]);
      yield* TestClock.adjust("2 minutes");
      world.hiscoresOf.set("Alice", attack(5_000));
      world.hiscoresOf.set("No profile", attack(300));
      assert.deepInclude(yield* runJobs, { competition: 2 });
      assert.sameMembers(yield* namesLookedUp, ["Alice", "No profile"]);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "- Alice 0",
        "- No profile 0",
      ]);
      // That was before the start, so it's only from there on.
      yield* TestClock.adjust("1 day");
      yield* syncAs("Alice", 5_100);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Alice 100",
        "- No profile 0",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks what a plugin that just synced can't know", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      const withKills = (zulrah: number) =>
        syncAs("Alice", 1_000, { killCounts: { zulrah } });
      yield* withKills(100);
      const id = yield* insertCompetition(clanId, {
        starts: 1,
        metrics: ["Zulrah"],
      });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* TestClock.adjust("30 seconds");
      yield* withKills(100);
      // The others were on a phone, last week.
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 500 });
      yield* TestClock.adjust("3 minutes");
      yield* runJobs;
      yield* TestClock.adjust("3 hours");
      yield* withKills(501);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 1"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("asks once for two competitions at the same moment", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      const other = yield* insertClan(null, "Other");
      yield* applyRoster(clanId, ["No profile"]);
      yield* applyRoster(other, ["no_profile"]);
      const ids = [
        yield* insertCompetition(clanId, { starts: 1 }),
        yield* insertCompetition(clanId, { starts: 1, metrics: ["Mining"] }),
        yield* insertCompetition(other, { starts: 1 }),
      ];
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* TestClock.adjust("2 minutes");
      world.hiscores = ranked({ Attack: 9, Mining: 9 });
      assert.deepInclude(yield* runJobs, { competition: 1 });
      assert.lengthOf(yield* namesLookedUp, 1);
      for (const id of ids) {
        assert.strictEqual((yield* readRanking(id)).unknown, 0);
      }
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("waits for hiscores that are down", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertIdle("Alice", 3, { Attack: 1_000 }, IN_CLAN);
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      world.hiscores = "down";
      yield* TestClock.adjust("2 minutes");
      assert.deepInclude(yield* runJobs, { down: 1 });
      world.hiscores = attack(5_000);
      yield* TestClock.adjust("6 minutes");
      assert.deepInclude(yield* runJobs, { competition: 1 });
      yield* syncAs("Alice", 5_001);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 1"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is found in the clan also after it got another name", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* insertMember("Alice", { clanName: "New Pax" });
      yield* insertMember("Bob");
      yield* sql`update clans set name = 'New Pax' where id = ${clanId}`;
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?"]);
      assert.strictEqual((yield* readRanking(id)).clanName, "New Pax");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has who is on the list and didn't sync since another name", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Bob", { clanName: "New Pax" });
      yield* insertMember("Left");
      yield* applyRoster(clanId, ["Alice", "Bob"]);
      yield* insert("clan_name_changes", {
        clanId,
        oldName: "The Pax",
        newName: "New Pax",
      });
      yield* sql`update clans set name = 'New Pax' where id = ${clanId}`;
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice ?", "- Bob ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("waits for a change that is being saved", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId, { starts: 1 });
      yield* TestClock.adjust("1 hour");
      const saving = sql.withTransaction(
        Effect.gen(function* () {
          yield* sql`
            update competitions
            set starts_at = starts_at + interval '1 hour' where id = ${id}
          `;
          yield* sleep(300);
        }),
      );
      yield* Effect.all([saving, Effect.andThen(sleep(100), advance)], {
        concurrency: "unbounded",
      });
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), []);
      yield* TestClock.adjust("1 hour");
      yield* advance;
      assert.lengthOf(yield* rankingOf(id), 1);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("while it goes on", () => {
  it.effect("who is new on a list joins, and counts from then", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertIdle("Alice", 3, { Attack: 1_000 }, IN_CLAN);
      yield* applyRoster(clanId, ["Alice"]);
      const id = yield* insertCompetition(clanId, { starts: 1, ends: 72 });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      yield* insertMember("Bob");
      yield* syncAs("Bob", 7_000);
      yield* TestClock.adjust("1 day");
      yield* syncAs("Bob", 8_000);
      yield* applyRoster(clanId, ["Bob", "Carol"]);
      yield* advance;
      yield* TestClock.adjust("1 day");
      yield* syncAs("Bob", 8_500);
      // Who isn't on it anymore stays.
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Bob 500",
        "- Alice 0",
        "- Carol ?",
      ]);
      const { players } = yield* readRanking(id);
      assert.isNotNull(players[0]?.countedFrom);
      // The next list is too late.
      yield* TestClock.adjust("1 day");
      yield* applyRoster(clanId, ["Dave"]);
      yield* advance;
      assert.lengthOf(yield* rankingOf(id), 3);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("the hiscores know of who doesn't sync, before the end", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      const id = yield* insertCompetition(clanId, { starts: -48, ends: 13 });
      const old = { totalsAt: "2026-01-01", totalsSource: "plugin" };
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], old);
      yield* insertCompetitor(id, "Bob", [[1_000], [1_000]], old);
      yield* syncAs("Bob", 1_000);
      yield* runJobs;
      assert.deepStrictEqual(yield* namesLookedUp, []);
      world.hiscores = attack(1_700);
      yield* TestClock.adjust("70 minutes");
      yield* runJobs;
      assert.deepStrictEqual(yield* namesLookedUp, ["Alice"]);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 700", "- Bob 0"]);
      // Only who gained something, two hours before the end.
      yield* TestClock.adjust("10 hours");
      yield* runJobs;
      assert.deepStrictEqual(yield* namesLookedUp, ["Alice", "Alice"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("someone else's numbers don't count", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* turnChecksOn();
      const id = yield* insertCompetition(yield* insertClan());
      yield* insertMember("Alice");
      yield* insertCompetitor(id, "Alice", [[1_000], [1_500]], {
        totalsAt: "2026-12-31",
        totalsSource: "hiscores",
        startSource: "known",
        nextCheckAt: "2026-12-31",
      });
      world.hiscores = attack(900);
      assert.deepInclude(yield* runJobs, { competition_someone_else: 1 });
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 500"]);
      assert.deepStrictEqual(
        yield* sql`select next_check_at from competition_players`,
        [{ nextCheckAt: null }],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect(
    "doesn't give a name's numbers to who only had that name once",
    () =>
      Effect.gen(function* () {
        const world = yield* World;
        yield* turnChecksOn();
        const clanId = yield* insertClan();
        yield* applyRoster(clanId, ["Alice", "No profile"]);
        yield* insertMember("Alice");
        const id = yield* insertCompetition(clanId, { ends: 2 });
        yield* insertCompetitor(id, "Alice", [[1_000], [5_000]]);
        yield* insertCompetitor(id, "No profile", [[1_000], [9_000]], {
          hasProfile: false,
          totalsSource: "hiscores",
        });
        // Anyone can send any name, and this one has a lot of XP.
        world.hiscoresOf.set("Alice", attack(5_000));
        world.hiscoresOf.set("No profile", attack(9_000));
        world.hiscoresOf.set("Stranger", attack(5_000_000));
        yield* syncAs("Stranger", 9_000, { username: "No profile" });
        yield* syncAs("Stranger", 5_000_000);
        for (let hour = 0; hour < 12; hour++) {
          yield* TestClock.adjust("1 hour");
          yield* runJobs;
        }
        assert.deepStrictEqual(yield* rankingOf(id), [
          "1 No profile 8000",
          "2 Alice 4000",
        ]);
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("nobody is asked about under a name that isn't theirs", () =>
    Effect.gen(function* () {
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      const due = { nextCheckAt: "2026-12-31" };
      yield* insertMember("Alice", { pendingUsername: "Malice" });
      yield* insertMember("Bob", { username: placeholderUsername() });
      yield* insertCompetitor(id, "Alice", [[1], [5]], due);
      yield* insertCompetitor(id, "Bob", [[1], [5]], due);
      const counts = yield* runJobs;
      assert.deepInclude(counts, { name_contested: 1, no_name: 1 });
      assert.deepStrictEqual(yield* namesLookedUp, []);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("an answer about an old name doesn't count", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const id = yield* insertCompetition(yield* insertClan());
      yield* syncAs("Alice", 1_000);
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], {
        nextCheckAt: "2026-12-31",
        startSource: "known",
        totalsAt: "2026-12-31",
        totalsSource: "plugin",
      });
      // That one now belongs to someone who has more.
      world.hiscores = attack(9_000);
      yield* whenAsked(syncAs("Alice", 1_100, { username: "Malice" }));
      assert.deepInclude(yield* runJobs, { synced: 1 });
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Malice 100"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("counts from 0 for who never killed it", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["Alice"]);
      const id = yield* insertCompetition(clanId, {
        starts: 1,
        ends: 24,
        metrics: ["Zulrah"],
      });
      yield* TestClock.adjust("1 hour");
      yield* advance;
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 0 });
      yield* TestClock.adjust("3 minutes");
      yield* runJobs;
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 30 });
      yield* hours(24);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 30"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("takes back kills that someone never had", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertMember("Faker");
      const id = yield* insertCompetition(yield* insertClan(), {
        ends: 24,
        metrics: ["Zulrah"],
      });
      yield* insertCompetitor(id, "Faker", [[0], [0]], {
        totalsSource: "plugin",
        totalsAt: "2026-12-31",
      });
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 0 });
      yield* syncAs("Faker", 1_000, { killCounts: { zulrah: 900 } });
      yield* hours(33);
      assert.deepStrictEqual(yield* rankingOf(id), ["- Faker 0"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("a sync that wasn't counted is counted by the next check", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* turnChecksOn();
      const id = yield* insertCompetition(yield* insertClan());
      yield* syncAs("Alice", 1_000);
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], {
        totalsAt: "2026-12-31",
        totalsSource: "plugin",
      });
      yield* sql`alter table competition_players rename to gone`;
      yield* syncAs("Alice", 1_400);
      yield* sql`alter table gone rename to competition_players`;
      yield* sql`update competition_players set next_check_at = '2026-12-31'`;
      world.hiscores = attack(1_000);
      yield* runJobs;
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 400"]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("the end", () => {
  const AT_START = { totalsSource: "plugin", totalsAt: "2026-12-31" };

  it.effect("takes back what the plugin made up", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Faker");
      const id = yield* insertCompetition(clanId, { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], AT_START);
      yield* insertCompetitor(id, "Faker", [[1_000], [1_000]], AT_START);
      yield* TestClock.adjust("30 minutes");
      yield* syncAs("Alice", 1_500);
      yield* syncAs("Faker", 900_000);
      world.hiscoresOf.set("Alice", attack(1_500));
      world.hiscoresOf.set("Faker", attack(1_001));

      // The hiscores can be behind on both of them.
      yield* TestClock.adjust("36 minutes");
      yield* runJobs;
      assert.strictEqual(yield* statusOf(id), "provisional");
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Faker 899000",
        "2 Alice 500",
      ]);
      yield* hours(7);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Alice 500",
        "2 Faker 1",
      ]);
      assert.strictEqual(yield* statusOf(id), "final");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps honest numbers when the syncs stop and they play on", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(yield* insertClan(), { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], AT_START);
      yield* TestClock.adjust("61 minutes");
      yield* syncAs("Alice", 90_000);
      world.hiscores = attack(1_000);
      yield* hours(4);
      assert.strictEqual(yield* statusOf(id), "provisional");
      world.hiscores = attack(140_000);
      yield* hours(3);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 89000"]);
      assert.strictEqual(yield* statusOf(id), "final");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("takes it back from who made up their start too", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertIdle("Faker", 3, { Attack: 20_000_000 }, IN_CLAN);
      world.hiscores = attack(1_000_000);
      const id = yield* insertCompetition(clanId, { starts: 1, ends: 26 });
      yield* hours(5);
      yield* syncAs("Faker", 29_000_000);
      yield* hours(36);
      assert.deepStrictEqual(yield* rankingOf(id), ["- Faker 0"]);
      assert.strictEqual(yield* statusOf(id), "final");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has the kills that a plugin didn't hear of", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(clanId, {
        ends: 1,
        metrics: ["Zulrah"],
      });
      yield* insertCompetitor(id, "Alice", [[100], [100]], AT_START);
      // On a phone. Then they log in on their computer, around the end.
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 480 });
      yield* TestClock.adjust("61 minutes");
      yield* syncAs("Alice", 1_000, { killCounts: { zulrah: 100 } });
      yield* TestClock.adjust("5 minutes");
      yield* runJobs;
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 380"]);
      // What they do after it doesn't count.
      world.hiscores = ranked({ Attack: 1_000 }, { Zulrah: 510 });
      yield* hours(8);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 380"]);
      assert.strictEqual(yield* statusOf(id), "final");
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is that of the clock for someone who plays on", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertMember("Alice");
      const id = yield* insertCompetition(yield* insertClan(), { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], AT_START);
      yield* TestClock.adjust("50 minutes");
      yield* syncAs("Alice", 1_500);
      yield* TestClock.adjust("11 minutes");
      yield* syncAs("Alice", 1_600);
      // They log out long after it, with more.
      yield* TestClock.adjust("1 hour");
      yield* syncAs("Alice", 4_000);
      yield* runJobs;
      world.hiscores = attack(4_500);
      yield* TestClock.adjust("2 hours");
      yield* runJobs;
      yield* advance;
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 600"]);
      assert.strictEqual(yield* statusOf(id), "final");
      const { players } = yield* readRanking(id);
      assert.isTrue(players[0]?.isConfirmed);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves the first minutes after it to the plugin", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      yield* insertIdle("Alice", 3, { Attack: 1_000 }, IN_CLAN);
      const id = yield* insertCompetition(yield* insertClan(), { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], {
        ...AT_START,
        nextCheckAt: "2026-12-31",
      });
      yield* TestClock.adjust("61 minutes");
      // The player is logged in, so they don't know yet.
      world.hiscores = attack(1_200);
      assert.deepInclude(yield* runJobs, { competition: 1 });
      yield* syncAs("Alice", 1_500);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 500"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("is final after a day without the hiscores", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["Alice", "No profile"]);
      yield* insertIdle("Alice", 0, { Attack: 1_000 }, IN_CLAN);
      const id = yield* insertCompetition(clanId, { starts: 1, ends: 3 });
      yield* TestClock.adjust("1 hour");
      yield* runJobs;
      yield* TestClock.adjust("1 hour");
      yield* syncAs("Alice", 1_500);
      yield* TestClock.adjust("2 hours");
      yield* runJobs;
      assert.strictEqual(yield* statusOf(id), "provisional");
      yield* TestClock.adjust("23 hours");
      yield* runJobs;
      assert.strictEqual(yield* statusOf(id), "final");
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 Alice 500",
        "- No profile ?",
      ]);
      const { players } = yield* readRanking(id);
      assert.isFalse(players[0]?.isConfirmed);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't wait for who isn't on the hiscores", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* turnChecksOn();
      world.hiscores = null;
      const clanId = yield* insertClan();
      yield* applyRoster(clanId, ["No profile"]);
      const id = yield* insertCompetition(clanId, { ends: 1 });
      yield* insertCompetitor(id, "No profile", [[null], [null]], {
        hasProfile: false,
      });
      yield* TestClock.adjust("70 minutes");
      for (let turn = 0; turn < 6; turn++) {
        yield* runJobs;
        yield* TestClock.adjust("2 hours");
      }
      assert.strictEqual(yield* statusOf(id), "final");
      assert.deepStrictEqual(yield* rankingOf(id), ["- No profile ?"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't wait for who is banned, and that says nothing", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("Alice");
      yield* insertMember("Faker");
      const id = yield* insertCompetition(clanId, { ends: 1 });
      yield* insertCompetitor(id, "Alice", [[1_000], [1_000]], AT_START);
      yield* insertCompetitor(id, "Faker", [[1_000], [9_000]], AT_START);
      yield* ban("Faker");
      yield* TestClock.adjust("61 minutes");
      yield* syncAs("Alice", 1_000);
      yield* TestClock.adjust("5 minutes");
      yield* advance;
      assert.strictEqual(yield* statusOf(id), "final");
      assert.deepStrictEqual(yield* rankingOf(id), ["- Alice 0"]);
    }).pipe(Effect.provide(TestLayer)),
  );
});
