import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import { insert } from "@runeprofile/database/testing";

import { BossRecords } from "../boss-records/boss-records.ts";
import {
  checkNow,
  checkRowOf,
  insertIdle,
  ranked,
  savedPlayer,
} from "../testing/hiscore-checks.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf, insertActivity, uuid } from "../testing/rows.ts";
import { TestLayer, World, sync } from "../testing/world.ts";
import { HiscoreGains } from "./hiscore-gains.ts";

const EXAMPLE = {
  id: accountIdOf("Example"),
  username: "Example",
  killCounts: { zulrah: 10 },
};

const COOKS_ASSISTANT = 17;
const TWISTED_BOW = 20997;

describe("the first sync after the hiscores had more", () => {
  /** They had 1000 in Attack, 2000 in Mining and 10 kills. */
  const start = Effect.gen(function* () {
    const world = yield* World;
    yield* insertIdle("Example", 9);
    yield* insert("boss_records", {
      accountId: EXAMPLE.id,
      killCounts: { zulrah: 10 },
      personalBests: {},
      highestKillCounts: { Zulrah: 10 },
    });
    world.hiscores = ranked(
      { Attack: 9_000, Cooking: 500 },
      { Zulrah: 400, Vorkath: 60 },
    );
    yield* checkNow("Example");
    assert.strictEqual((yield* savedPlayer("Example")).attack, 9_000);
    return world;
  });

  it.effect("agrees, so everything stays", () =>
    Effect.gen(function* () {
      yield* start;
      yield* sync({
        ...EXAMPLE,
        skills: { Attack: 9_100, Mining: 2_000, Cooking: 500 },
      });
      const { attack, kills } = yield* savedPlayer("Example");
      assert.strictEqual(attack, 9_100);
      // The plugin that counts kills can be behind.
      assert.deepStrictEqual(kills, { Zulrah: 400, Vorkath: 60 });
      assert.strictEqual((yield* checkRowOf("Example"))?.raisedFrom, null);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has less, so it was someone else and their numbers go", () =>
    Effect.gen(function* () {
      const world = yield* start;
      yield* insertActivity({
        id: uuid(1),
        by: "Example",
        at: "2026-01-01",
        type: "level_up",
        data: { name: "Attack", level: 50 },
      });
      // A day with their numbers is over too, and it gives them a level.
      yield* TestClock.adjust("1 day");
      world.hiscores = ranked(
        { Attack: 13_034_431, Cooking: 500 },
        { Zulrah: 1_000, Vorkath: 60 },
      );
      yield* checkNow("Example");
      const wrong = yield* savedPlayer("Example");
      assert.sameMembers(
        wrong.events.map(({ type }) => type),
        ["level_up", "level_up", "kc_milestone"],
      );

      yield* sync({
        ...EXAMPLE,
        skills: { Attack: 1_100, Mining: 2_000 },
        killCounts: { zulrah: 11 },
      });
      const right = yield* savedPlayer("Example");
      assert.deepInclude(right, { attack: 1_100, kills: { Zulrah: 11 } });
      assert.deepStrictEqual(
        right.xp.filter((xp) => (xp ?? 0) > 0),
        [1_100, 2_000],
      );
      assert.deepStrictEqual(right.events, [
        { type: "level_up", data: { name: "Attack", level: 50 } },
      ]);
      assert.deepStrictEqual(
        right.history.flatMap(({ totals }) => totals),
        [1_000, 2_000, 10],
      );
      assert.deepInclude(yield* checkRowOf("Example"), {
        raisedFrom: null,
        activityIds: [],
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("has nothing in a skill they got", () =>
    Effect.gen(function* () {
      yield* start;
      // Mining and Attack went up since, but they never cooked.
      yield* sync({
        ...EXAMPLE,
        skills: { Attack: 9_100, Mining: 2_500, Cooking: 0 },
      });
      const { xp, history } = yield* savedPlayer("Example");
      assert.deepStrictEqual(
        xp.filter((xp) => (xp ?? 0) > 0),
        [9_100, 2_500],
      );
      assert.lengthOf(history, 1);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("settles it for the one after it", () =>
    Effect.gen(function* () {
      yield* start;
      yield* sync({ ...EXAMPLE, skills: { Attack: 1_200, Mining: 2_000 } });
      // Nothing is taken back twice.
      yield* sync({ ...EXAMPLE, skills: { Attack: 1_100, Mining: 2_000 } });
      assert.strictEqual((yield* savedPlayer("Example")).attack, 1_200);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("says nothing while the game is still loading", () =>
    Effect.gen(function* () {
      yield* start;
      yield* sync({ ...EXAMPLE, skills: { Attack: 0, Mining: 0 } });
      assert.strictEqual((yield* savedPlayer("Example")).attack, 9_000);
      assert.isNotNull((yield* checkRowOf("Example"))?.raisedFrom);

      yield* sync({ ...EXAMPLE, skills: { Attack: 1_100, Mining: 2_000 } });
      assert.strictEqual((yield* savedPlayer("Example")).attack, 1_100);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("until then, a name is judged by what they synced", () =>
    Effect.gen(function* () {
      yield* start;
      const hiscoreGains = yield* HiscoreGains;
      assert.deepStrictEqual(yield* hiscoreGains.reportedSkills(EXAMPLE.id), [
        { name: "Attack", xp: 1_000 },
        { name: "Mining", xp: 2_000 },
      ]);
      yield* sync({ ...EXAMPLE, skills: { Attack: 9_100, Cooking: 500 } });
      assert.deepStrictEqual(yield* hiscoreGains.reportedSkills(EXAMPLE.id), [
        { name: "Attack", xp: 9_100 },
        { name: "Mining", xp: 2_000 },
        { name: "Cooking", xp: 500 },
      ]);
    }).pipe(Effect.provide(TestLayer)),
  );
});

describe("what the hiscores had of someone else", () => {
  it.effect("goes from every month, also when there was nothing before", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const hiscoreGains = yield* HiscoreGains;
      yield* insertIdle("Example", 9, {});
      world.hiscores = ranked({ Attack: 9_000, Cooking: 500 }, { Zulrah: 400 });
      yield* checkNow("Example");
      yield* TestClock.adjust("40 days");
      world.hiscores = ranked({ Attack: 9_500, Cooking: 500 }, { Zulrah: 600 });
      yield* checkNow("Example");
      assert.isNotEmpty((yield* savedPlayer("Example")).history);
      assert.deepStrictEqual(
        yield* hiscoreGains.reportedSkills(EXAMPLE.id),
        [],
      );

      yield* sync({ ...EXAMPLE, skills: { Attack: 1_000 } });
      assert.deepInclude(yield* savedPlayer("Example"), {
        attack: 1_000,
        kills: { Zulrah: 10 },
        history: [],
        // All of it would be news.
        events: [],
        forceResync: false,
      });
    }).pipe(Effect.provide(TestLayer)),
  );

  /** They had 450 kills, and the hiscores say 2600. */
  const withKills = Effect.gen(function* () {
    const world = yield* World;
    const bossRecords = yield* BossRecords;
    yield* insertIdle("Example", 3);
    yield* insert("boss_records", {
      accountId: EXAMPLE.id,
      killCounts: { zulrah: 450 },
      personalBests: {},
      highestKillCounts: { Zulrah: 450 },
    });
    world.hiscores = ranked({ Attack: 1_100 }, { Zulrah: 2_600 });
    yield* checkNow("Example");
    yield* TestClock.adjust("1 day");
    return {
      world,
      report: (zulrah: number) =>
        asRequest(
          bossRecords.report(EXAMPLE.id, {
            killCounts: { zulrah },
            personalBests: {},
          }),
        ),
    };
  });
  const kc = (kc: number) => ({
    type: "kc_milestone" as const,
    data: { boss: "Zulrah", kc },
  });
  const theirSync = (zulrah: number) =>
    sync({
      ...EXAMPLE,
      skills: { Attack: 1_050, Mining: 2_000 },
      killCounts: { zulrah },
    });

  it.effect("hid a milestone that the plugin told about", () =>
    Effect.gen(function* () {
      const { world, report } = yield* withKills;
      yield* report(505);
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, [
        kc(2_500),
      ]);

      yield* theirSync(510);
      assert.deepInclude(yield* savedPlayer("Example"), {
        kills: { Zulrah: 510 },
        events: [kc(500)],
      });
      assert.deepStrictEqual(
        world.posted.flatMap(({ activities }) => activities),
        [kc(2_500), kc(500)],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("leaves the kills of each day where they were", () =>
    Effect.gen(function* () {
      const { world, report } = yield* withKills;
      const sql = yield* SqlClient.SqlClient;
      const dayOf = Effect.map(DateTime.now, DateTime.formatIsoDateUtc);
      const days: Array<string> = [];
      for (const kills of [505, 700, 1_010]) {
        days.push(yield* dayOf);
        yield* report(kills);
        yield* TestClock.adjust("5 days");
      }
      yield* theirSync(1_020);

      assert.deepStrictEqual(
        yield* sql`
          select created_at::date::text as day, (data->>'kc')::int as kc
          from activities order by created_at
        `,
        [
          { day: days[0], kc: 500 },
          { day: days[2], kc: 1_000 },
        ],
      );
      const { history } = yield* savedPlayer("Example");
      const zulrah = history.flatMap(({ month, days, totals }) =>
        days.flatMap((day, i) =>
          day > 0 && [505, 700, 1_010].includes(totals[i] ?? 0)
            ? [`${month.slice(0, 8)}${String(day).padStart(2, "0")}`]
            : [],
        ),
      );
      assert.deepStrictEqual(zulrah, days);
      // The first is too old to tell, and the hiscores' own was in time.
      assert.deepStrictEqual(
        world.posted.flatMap(({ activities }) => activities),
        [kc(2_500), kc(1_000)],
      );
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("makes no first kill of the first count", () =>
    Effect.gen(function* () {
      const { world } = yield* withKills;
      const bossRecords = yield* BossRecords;
      const first = { "tzkal-zuk": 1 };
      yield* asRequest(
        bossRecords.report(EXAMPLE.id, {
          killCounts: first,
          personalBests: {},
        }),
      );
      const posted = world.posted.length;
      yield* sync({
        ...EXAMPLE,
        skills: { Attack: 1_050, Mining: 2_000 },
        killCounts: first,
      });
      assert.lengthOf(world.posted, posted);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("doesn't make a milestone twice", () =>
    Effect.gen(function* () {
      const { world, report } = yield* withKills;
      // More than the hiscores had, so this one was in time.
      yield* report(5_005);
      yield* theirSync(5_010);
      assert.deepStrictEqual((yield* savedPlayer("Example")).events, [
        kc(5_000),
      ]);
      assert.lengthOf(world.posted, 2);
    }).pipe(Effect.provide(TestLayer)),
  );
});

it.effect("a resync waits until the game is loaded, without news", () =>
  Effect.gen(function* () {
    const world = yield* World;
    yield* insertIdle("Example", 3, undefined, { forceResync: true });
    yield* sync({
      ...EXAMPLE,
      skills: { Attack: 0, Mining: 0 },
      quests: { [COOKS_ASSISTANT]: 2 },
      items: { [TWISTED_BOW]: 1 },
    });
    assert.deepInclude(yield* savedPlayer("Example"), {
      attack: 1_000,
      events: [],
      forceResync: true,
    });
    assert.lengthOf(world.posted, 0);
    yield* sync({ ...EXAMPLE, skills: { Attack: 900, Mining: 2_000 } });
    assert.deepInclude(yield* savedPlayer("Example"), {
      attack: 900,
      forceResync: false,
    });
  }).pipe(Effect.provide(TestLayer)),
);
