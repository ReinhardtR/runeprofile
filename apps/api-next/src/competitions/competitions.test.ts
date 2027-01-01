import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";

import {
  applyRoster,
  inHours,
  insertCompetition,
  insertCompetitor,
  rankingOf,
  readRanking,
} from "../testing/competitions.ts";
import { readBothWays } from "../testing/pages.ts";
import { accountIdOf, insertClan, insertMember } from "../testing/rows.ts";
import { tagOf } from "../testing/tag-of.ts";
import { TestLayer } from "../testing/world.ts";
import { Competitions } from "./competitions.ts";

const listOf = Effect.fnUntraced(function* (clan: string) {
  const competitions = yield* Competitions;
  const { rows } = yield* competitions.list(clan, {
    direction: "next",
    limit: 50,
  });
  return rows;
});
const titlesOf = (clan: string) =>
  Effect.map(listOf(clan), (rows) => rows.map(({ title }) => title));

const gained = (amount: number) => [[1_000], [1_000 + amount]] as const;

describe("the competitions of a clan", () => {
  it.effect("are there with the newest first, in pages", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const competitions = yield* Competitions;
      for (const [title, starts] of [
        ["A", -72],
        ["B", 48],
        ["C", -24],
        // At the same moment.
        ["D", -24],
        ["E", -48],
      ] as const) {
        yield* insertCompetition(clanId, { title, starts, ends: 72 });
      }
      assert.deepStrictEqual(yield* titlesOf("THE pax"), [
        "B",
        "D",
        "C",
        "E",
        "A",
      ]);
      const pages = [["B", "D"], ["C", "E"], ["A"]];
      assert.deepStrictEqual(
        yield* readBothWays(
          (query) => competitions.list("The Pax", query),
          ({ title }) => title,
        ),
        { there: pages, back: pages },
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("say how far they are", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const now = yield* inHours(0);
      yield* insertCompetition(clanId, { starts: 1, ends: 2 });
      yield* insertCompetition(clanId, { starts: -1, ends: 2 });
      yield* insertCompetition(clanId, { starts: -3, ends: -1 });
      yield* insertCompetition(clanId, {
        starts: -4,
        ends: -1,
        settledAt: now,
      });
      assert.deepStrictEqual(
        (yield* listOf("The Pax")).map(({ status }) => status),
        ["planned", "running", "provisional", "final"],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("don't show when they're cancelled, or when it's blocked", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const clanId = yield* insertClan();
      const other = yield* insertClan(null, "Other");
      const now = yield* inHours(0);
      const cancelled = yield* insertCompetition(clanId, { cancelledAt: now });
      const id = yield* insertCompetition(clanId, { title: "Ours" });
      yield* insertCompetition(other, { title: "Theirs" });
      assert.deepStrictEqual(yield* titlesOf("The Pax"), ["Ours"]);
      yield* sql`update clans set blocked_at = now() where id = ${clanId}`;
      assert.deepStrictEqual(yield* titlesOf("The Pax"), []);
      for (const gone of [cancelled, id, 404]) {
        assert.strictEqual(
          yield* tagOf(readRanking(gone)),
          "CompetitionNotFound",
        );
      }
    }).pipe(Effect.provide(TestLayer)),
  );
});

/** Without what tells two competitions apart. */
const readAll = Effect.fnUntraced(function* (competitionId: number) {
  const { id, startsAt, endsAt, ...rest } = yield* readRanking(competitionId);
  return rest;
});

describe("a ranking", () => {
  it.effect(
    "starts with who gained most, and ends with who we don't know",
    () =>
      Effect.gen(function* () {
        const clanId = yield* insertClan();
        const id = yield* insertCompetition(clanId, {
          metrics: ["Mining", "Attack"],
        });
        for (const name of ["Alice", "Bob", "Carol", "Dave", "Erin"]) {
          yield* insertMember(name);
        }
        yield* insertCompetitor(id, "Alice", [
          [10, 0],
          [15, 5],
        ]);
        yield* insertCompetitor(id, "Bob", [
          [null, 7],
          [null, 17],
        ]);
        yield* insertCompetitor(id, "Carol", [
          [1, 1],
          [1, 1],
        ]);
        yield* insertCompetitor(id, "Dave", [
          [null, null],
          [null, null],
        ]);
        yield* insertCompetitor(id, "Erin", [
          [0, 0],
          [1, 200],
        ]);

        const ranking = yield* readRanking(id);
        assert.deepStrictEqual(yield* rankingOf(id), [
          "1 Erin 201",
          "2 Alice 10",
          "2 Bob 10",
          "- Carol 0",
          "- Dave ?",
        ]);
        assert.deepInclude(ranking, {
          clanName: "The Pax",
          total: 5,
          unknown: 1,
          totalGained: 221,
        });
        // In the order of the metrics, which isn't the one they were sent in.
        assert.deepStrictEqual(ranking.metrics, ["Attack", "Mining"]);
        assert.deepStrictEqual(ranking.players[2]?.gains, [null, 10]);

        const competitions = yield* Competitions;
        const pages = [["Erin", "Alice"], ["Bob", "Carol"], ["Dave"]];
        assert.deepStrictEqual(
          yield* readBothWays(
            (query) =>
              Effect.map(
                competitions.get(id, query),
                ({ players, ...rest }) => ({
                  ...rest,
                  rows: players,
                }),
              ),
            ({ username }) => username,
          ),
          { there: pages, back: pages },
        );
        const wrong = yield* tagOf(
          competitions.get(id, { cursor: "x", direction: "next", limit: 2 }),
        );
        assert.strictEqual(wrong, "InvalidCursor");
      }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says from when someone is counted, if that isn't the start", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      const joined = "2026-12-24T12:00:00";
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      yield* insertCompetitor(id, "Alice", gained(2));
      yield* insertCompetitor(id, "Bob", gained(1), {
        startAt: joined,
        startSource: "known",
      });
      const { players } = yield* readRanking(id);
      assert.deepStrictEqual(
        players.map(({ countedFrom }) => countedFrom),
        [null, `${joined}.000Z`],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has who is on the list without a profile, by name", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      yield* insertMember("Alice");
      yield* insertCompetitor(id, "Alice", gained(1));
      yield* insertCompetitor(id, "By name", gained(2), { hasProfile: false });
      yield* applyRoster(clanId, ["Alice", "By name"]);
      const { players } = yield* readRanking(id);
      assert.deepStrictEqual(
        players.map(({ username, profile }) => [username, profile !== null]),
        [
          ["By name", false],
          ["Alice", true],
        ],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("keeps who left the clan, and who left for another one", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      yield* insertMember("Alice", { clanName: null });
      yield* insertMember("Bob", { clanName: "Other" });
      yield* insertCompetitor(id, "Alice", gained(2));
      yield* insertCompetitor(id, "Bob", gained(1));
      yield* applyRoster(clanId, ["Carol"]);
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 2", "2 Bob 1"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives no hint of who is banned or doesn't share their clan", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const names = ["Alice", "Shy", "Banned", "Mixed_up-name", "Old name"];
      yield* insertMember("Alice");
      yield* insertMember("Shy", { clanName: null });
      yield* insertMember("Banned");
      yield* insert("bans", {
        accountId: accountIdOf("Banned"),
        username: "Banned",
        reason: "other",
      });
      // They have a profile, but the row of the name doesn't know it yet.
      yield* insertMember("Mixed_Up-Name", { clanName: null });
      yield* insertMember("Waits", {
        clanName: null,
        pendingUsername: "Old name",
      });
      yield* insert("bans", {
        accountId: "gone".padEnd(28, "0"),
        username: "Gone",
        reason: "other",
      });
      yield* applyRoster(clanId, [...names, "Gone"]);

      const withThem = yield* insertCompetition(clanId);
      const without = yield* insertCompetition(clanId);
      yield* insertCompetitor(withThem, "Alice", gained(1));
      yield* insertCompetitor(without, "Alice", gained(1));
      yield* insertCompetitor(withThem, "Shy", gained(5));
      yield* insertCompetitor(withThem, "Banned", gained(4));
      for (const name of ["Mixed up name", "Old_name", "Gone"]) {
        yield* insertCompetitor(withThem, name, gained(3), {
          hasProfile: false,
        });
      }
      assert.deepStrictEqual(yield* rankingOf(withThem), ["1 Alice 1"]);
      assert.deepStrictEqual(yield* readAll(withThem), yield* readAll(without));
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("gives no hint of them either when they have another name", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      yield* insertMember("New shy", { clanName: null });
      yield* insertMember("Waits", { clanName: null, pendingUsername: "Bob" });
      const id = yield* insertCompetition(clanId);
      yield* insertCompetitor(id, "New shy", gained(2));
      yield* insertCompetitor(id, "Waits", gained(1));
      yield* insert("name_changes", {
        accountId: accountIdOf("New shy"),
        oldName: "Shy",
        newName: "New shy",
        changedAt: yield* inHours(1),
      });
      yield* applyRoster(clanId, ["Shy", "Bob"]);
      assert.deepStrictEqual(yield* rankingOf(id), []);
      // And now they left.
      yield* TestClock.adjust("2 hours");
      yield* applyRoster(clanId, ["Carol"]);
      assert.deepStrictEqual(yield* rankingOf(id), [
        "1 New shy 2",
        "2 Waits 1",
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has only profiles that say so for a clan without a list", () =>
    Effect.gen(function* () {
      const clanId = yield* insertClan();
      const id = yield* insertCompetition(clanId);
      yield* insertMember("Alice");
      yield* insertMember("Shy", { clanName: null });
      yield* insertCompetitor(id, "Alice", gained(1));
      yield* insertCompetitor(id, "Shy", gained(2));
      yield* insertCompetitor(id, "Gone", gained(3), { hasProfile: false });
      assert.deepStrictEqual(yield* rankingOf(id), ["1 Alice 1"]);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has nobody before the start", () =>
    Effect.gen(function* () {
      const id = yield* insertCompetition(yield* insertClan(), { starts: 1 });
      assert.deepStrictEqual(yield* rankingOf(id), []);
    }).pipe(Effect.provide(TestLayer)),
  );
});
