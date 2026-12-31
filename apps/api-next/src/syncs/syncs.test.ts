import { assert, describe, it } from "@effect/vitest";
import { Deferred, Effect, Fiber } from "effect";
import { SqlClient } from "effect/sql";

import { insert } from "@runeprofile/database/testing";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";
import {
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape/usernames";

import { BossRecords } from "../boss-records/boss-records.ts";
import { Players } from "../players/players.ts";
import { asRequest } from "../testing/request.ts";
import { accountIdOf } from "../testing/rows.ts";
import {
  KILLS,
  ME,
  TestLayer,
  World,
  sync,
  whenAsked,
} from "../testing/world.ts";

const HOLDER = accountIdOf("holder");
const BEAVER = 13322;
const HERON = 13320;
const TWISTED_BOW = 20997;
const CLAN = { name: "The Pax", rank: 1, icon: 1, title: "" };

const onOwnDatabase = Effect.provide(TestLayer);

/** What each of the players did, the oldest first. */
const activities = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  return yield* sql`select type, data from activities order by created_at, type`;
});

const accountOf = Effect.fnUntraced(function* (id = ME) {
  const sql = yield* SqlClient.SqlClient;
  const [account] = yield* sql<{
    readonly username: string;
    readonly pendingUsername: string | null;
    readonly forceResync: boolean;
    readonly forceResyncItems: boolean;
    readonly clanName: string | null;
    readonly gimGroupSize: number | null;
  }>`
    select username, pending_username, force_resync, force_resync_items,
      clan_name, gim_group_size
    from accounts where id = ${id}
  `;
  return account;
});

const knownAccount = Effect.flatMap(accountOf(), Effect.fromNullishOr);

const xpOf = Effect.fnUntraced(function* (id = ME) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ readonly xp: ReadonlyArray<number> }>`
    select xp from player_skills where account_id = ${id}
  `;
  return row?.xp;
});

const itemsOf = (ids: ReadonlyArray<number>) =>
  Object.fromEntries(ids.map((id) => [id, 1]));

describe("a sync", () => {
  it.effect("makes a profile, without news about it", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const first = yield* sync({
        clan: CLAN,
        items: { [TWISTED_BOW]: 1 },
        skills: { Attack: 13_034_431 },
      });
      assert.deepStrictEqual(first, { created: true, activities: 0 });
      assert.strictEqual((yield* accountOf())?.username, "Me");
      assert.deepStrictEqual(yield* xpOf(), [13_034_431]);
      assert.deepStrictEqual(yield* activities, []);
      assert.deepStrictEqual(world.posted, []);
    }).pipe(onOwnDatabase),
  );

  it.effect(
    "tells of what is new, on the profile, in the clan and on Discord",
    () =>
      Effect.gen(function* () {
        const world = yield* World;
        const sql = yield* SqlClient.SqlClient;
        yield* sync({ clan: CLAN, killCounts: { zulrah: 499 } });
        yield* sync({ clan: CLAN, killCounts: { zulrah: 500 } });

        const milestone = {
          type: "kc_milestone",
          data: { boss: "Zulrah", kc: 500 },
        } as const;
        assert.deepStrictEqual(yield* activities, [milestone]);
        assert.deepStrictEqual(
          yield* sql`select clan_name from clan_activities`,
          [{ clanName: "the pax" }],
        );
        assert.deepStrictEqual(
          world.posted.map(({ username, clanName, activities }) => ({
            username,
            clanName,
            activities,
          })),
          [{ username: "Me", clanName: "The Pax", activities: [milestone] }],
        );
        assert.deepStrictEqual(world.asked, []);
      }).pipe(onOwnDatabase),
  );

  it.effect("puts news in the feed of the clan that it mentions", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const feed = Effect.map(
        sql<{ readonly news: string }>`
          select clan_name || ': ' || activity_type as news from clan_activities
        `,
        (rows) => rows.map(({ news }) => news),
      );
      yield* sync({ clan: CLAN, killCounts: { zulrah: 499 } });
      yield* sync({
        clan: { ...CLAN, name: "The Pox" },
        killCounts: { zulrah: 500 },
        skills: { Attack: 2_000_000 },
      });
      const news = ["the pox: kc_milestone", "the pox: level_up"];
      assert.sameMembers(yield* feed, news);

      // Without a clan, only what bosses add goes to the one we know.
      yield* sync({
        killCounts: { zulrah: 1_000 },
        skills: { Attack: 13_034_431 },
      });
      assert.sameMembers(yield* feed, [...news, "the pox: kc_milestone"]);
    }).pipe(onOwnDatabase),
  );

  it.effect(
    "compares with the database when KV has nothing or something old",
    () =>
      Effect.gen(function* () {
        const world = yield* World;
        const sql = yield* SqlClient.SqlClient;
        yield* sync({ skills: { Attack: 1_000 } });
        const old = [...world.kv];
        yield* sync({ skills: { Attack: 110_000 } });
        const news = yield* activities;
        assert.strictEqual(news.length, 1);

        world.kv.clear();
        yield* sync({ skills: { Attack: 110_000 } });
        for (const [key, value] of old) world.kv.set(key, value);
        yield* sync({ skills: { Attack: 110_000 } });
        assert.deepStrictEqual(yield* activities, news);

        // An admin took something off, which leaves the time of the last sync.
        yield* sql`update player_skills set xp = '{1000}'`;
        world.kv.clear();
        yield* sync({ skills: { Attack: 1_100 } });
        assert.deepStrictEqual(yield* xpOf(), [1_100]);
      }).pipe(onOwnDatabase),
  );

  it.effect("keeps what an old or a new plugin sends the same way", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const saved = Effect.all([
        sql`select tiers, counts from player_diaries`,
        sql`select varps from combat_achievement_varps`,
        sql`select kill_counts from boss_records`,
      ]);
      const expected: Effect.Success<typeof saved> = [
        [{ tiers: [1], counts: [19] }],
        [{ varps: { 3116: -5 } }],
        [{ killCounts: { zulrah: 10, "tormented demon": 2073 } }],
      ];
      yield* sync({
        achievementDiaryTiers: [
          { areaId: 0, tierIndex: 1, completedCount: 19 },
        ],
        combatAchievementVarps: { 3116: -5 },
        killCounts: { zulrah: 10, "tormented demon": 2073 },
      });
      assert.deepStrictEqual(yield* saved, expected);

      yield* sql`truncate accounts cascade`;
      yield* sql`truncate boss_records, combat_achievement_varps`;
      yield* sync({
        killCounts: { zulrah: 10 },
        varps: { 3116: -5, 4240: 2073 },
        varbits: { 6288: 19 },
      });
      assert.deepStrictEqual(yield* saved, expected);
    }).pipe(onOwnDatabase),
  );

  it.effect("keeps a clan and group size that it doesn't mention", () =>
    Effect.gen(function* () {
      yield* sync({ accountType: 4, gimGroupSize: 3, clan: CLAN });
      yield* sync({ accountType: 4 });
      const { clanName, gimGroupSize } = yield* knownAccount;
      assert.deepStrictEqual([clanName, gimGroupSize], ["The Pax", 3]);
      yield* sync({
        accountType: 0,
        gimGroupSize: 3,
        clan: { name: "", rank: -1, icon: -1, title: "" },
      });
      const left = yield* knownAccount;
      assert.deepStrictEqual([left.clanName, left.gimGroupSize], [null, null]);
    }).pipe(onOwnDatabase),
  );

  it.effect("notes items that aren't in the log, until it has them", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const [first = 0, extra = 0, ...log] = COLLECTION_LOG_ITEM_IDS.slice(
        0,
        42,
      );
      const key = `item-discrepancy:${ME}`;
      const both = { ...itemsOf([...log, extra]), [first]: 3 };
      yield* sync({ items: both });
      yield* sync({ items: { ...itemsOf(log), [first]: 1 } });
      const found = JSON.parse(world.kv.get(key) ?? "");
      assert.deepStrictEqual(found.items, [
        { itemId: extra, realQuantity: 0, storedQuantity: 1 },
      ]);
      assert.strictEqual(found.username, "Me");

      // A few items say nothing about the others.
      yield* sync({ items: { [extra]: 1 } });
      assert.isTrue(world.kv.has(key));
      yield* sync({ items: both });
      assert.isFalse(world.kv.has(key));
    }).pipe(onOwnDatabase),
  );
});

describe("a resync", () => {
  it.effect("only hides what it corrects", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const log = COLLECTION_LOG_ITEM_IDS.slice(0, 40);
      const wrong = COLLECTION_LOG_ITEM_IDS[50] ?? 0;
      const resync = Effect.map(
        accountOf(),
        (account) => [account?.forceResync, account?.forceResyncItems] as const,
      );
      yield* sync({
        skills: { Attack: 13_034_431, Hitpoints: 1_000 },
        items: itemsOf([...log.slice(0, 30), wrong]),
      });
      yield* sql`update accounts set force_resync = true, force_resync_items = true`;

      // Lower Attack, and Hitpoints passes level 50 while we weren't looking.
      yield* sync({ skills: { Attack: 1_000, Hitpoints: 110_000 } });
      assert.deepStrictEqual(yield* xpOf(), [1_000, 110_000]);
      assert.deepStrictEqual(yield* activities, []);
      assert.deepStrictEqual(yield* resync, [false, true]);

      // From here on it's real progress again, also before the items came in.
      yield* sync({ skills: { Attack: 1_000, Hitpoints: 280_000 } });
      const hitpoints = {
        type: "level_up",
        data: { name: "Hitpoints", level: 60 },
      };
      assert.deepStrictEqual(yield* activities, [hitpoints]);

      // The whole log takes out the wrong item. The ones it adds can be old.
      yield* sync({ skills: { Attack: 15_000 }, items: itemsOf(log) });
      assert.deepStrictEqual(yield* activities, [
        hitpoints,
        { type: "level_up", data: { name: "Attack", level: 30 } },
      ]);
      const [items] = yield* sql<{ ids: ReadonlyArray<number> }>`
        select ids from player_items
      `;
      assert.deepStrictEqual(
        items?.ids,
        [...log].toSorted((a, b) => a - b),
      );
      assert.deepStrictEqual(yield* resync, [false, false]);
    }).pipe(onOwnDatabase),
  );

  for (const flag of ["force_resync", "force_resync_items"]) {
    it.effect(`doesn't trust what KV remembers, with ${flag}`, () =>
      Effect.gen(function* () {
        const world = yield* World;
        const sql = yield* SqlClient.SqlClient;
        const log = COLLECTION_LOG_ITEM_IDS.slice(0, 40);
        yield* sync({ items: itemsOf(log) });
        const old = [...world.kv];

        // An admin deletes them, but KV still gives what was there before.
        yield* sql`truncate player_items`;
        yield* sql`update accounts set ${sql(flag)} = true`;
        for (const [key, value] of old) world.kv.set(key, value);
        yield* sync({ items: itemsOf(log) });
        const [saved] = yield* sql<{ readonly ids: ReadonlyArray<number> }>`
          select ids from player_items
        `;
        assert.strictEqual(saved?.ids.length, log.length);
        assert.deepStrictEqual(yield* activities, []);
      }).pipe(onOwnDatabase),
    );
  }
});

describe("a sync after an admin deleted an item", () => {
  const NEW = COLLECTION_LOG_ITEM_IDS[50] ?? 0;
  const logOf = (size: number) => COLLECTION_LOG_ITEM_IDS.slice(0, size);

  /** As the admin site does. */
  const deleteFirst = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`update accounts set force_resync_items = true`;
    yield* sql`
      update player_items
      set ids = ids[2:], quantities = quantities[2:], logged_at = logged_at[2:]
    `;
  });
  const countItems = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [saved] = yield* sql<{ readonly ids: ReadonlyArray<number> }>`
      select ids from player_items
    `;
    return saved?.ids.length;
  });
  const isWaiting = Effect.map(
    knownAccount,
    ({ forceResyncItems }) => forceResyncItems,
  );
  /** What was saved and posted about items. */
  const news = Effect.gen(function* () {
    const { posted } = yield* World;
    return [
      (yield* activities).length,
      posted.flatMap(({ activities }) => activities).length,
    ];
  });

  const logs = [
    // One item that we don't have is what a new item looks like too.
    { size: 1, expected: { news: [1, 1], isWaiting: true } },
    ...[5, 19, 20].map((size) => ({
      size,
      expected: { news: [0, 0], isWaiting: false },
    })),
  ];
  for (const { expected, size } of logs) {
    it.effect(`brings it back with a log of ${size}`, () =>
      Effect.gen(function* () {
        yield* sync({ items: itemsOf(logOf(size)) });
        yield* deleteFirst;
        yield* sync({ items: itemsOf(logOf(size)) });
        assert.strictEqual(yield* countItems, size);
        assert.deepStrictEqual(
          { news: yield* news, isWaiting: yield* isWaiting },
          expected,
        );
      }).pipe(onOwnDatabase),
    );
  }

  for (const size of [1, 5, 19, 20, 40]) {
    it.effect(`tells once of a new item, for who has ${size}`, () =>
      Effect.gen(function* () {
        yield* sync({ items: itemsOf(logOf(size)) });
        yield* deleteFirst;
        yield* sync({ items: { [NEW]: 1 } });
        assert.deepStrictEqual(yield* news, [1, 1]);
        assert.strictEqual(yield* countItems, size);
        assert.isTrue(yield* isWaiting);

        yield* sync({ items: itemsOf([...logOf(size), NEW]) });
        assert.deepStrictEqual(yield* news, [1, 1]);
        assert.strictEqual(yield* countItems, size + 1);
        assert.isFalse(yield* isWaiting);
      }).pipe(onOwnDatabase),
    );
  }

  it.effect("takes nothing away when it only has a few of many items", () =>
    Effect.gen(function* () {
      const log = logOf(40);
      yield* sync({ items: itemsOf(log) });
      yield* deleteFirst;
      for (const some of [log.slice(10, 15), log.slice(10, 29)]) {
        yield* sync({ items: itemsOf(some) });
        assert.strictEqual(yield* countItems, 39);
        assert.isTrue(yield* isWaiting);
      }
      assert.deepStrictEqual(yield* news, [0, 0]);
    }).pipe(onOwnDatabase),
  );

  it.effect("leaves no note about items that it took away", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const key = `item-discrepancy:${ME}`;
      yield* sync({ items: itemsOf([...logOf(40), NEW]) });
      yield* sync({ items: itemsOf(logOf(40)) });
      assert.isTrue(world.kv.has(key));
      yield* deleteFirst;
      yield* sync({ items: itemsOf(logOf(40)) });
      assert.strictEqual(yield* countItems, 40);
      assert.isFalse(world.kv.has(key));
    }).pipe(onOwnDatabase),
  );
});

describe("loot", () => {
  it.effect("tells of a pet that was in the log, with the new count", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sync({
        clan: CLAN,
        items: { [BEAVER]: 1, [TWISTED_BOW]: 1 },
      });
      yield* sync({
        clan: CLAN,
        itemDeltas: { [BEAVER]: 1, [TWISTED_BOW]: 1, [HERON]: 1 },
        skills: { Attack: 13_034_431 },
      });
      const pet = {
        type: "pet_obtained",
        data: { itemId: BEAVER, count: 2 },
      };
      const news = yield* activities;
      assert.deepInclude(news, pet);
      assert.strictEqual(
        news.filter(({ type }) => type === "pet_obtained").length,
        1,
      );
      const clan = yield* sql`
        select activity_type from clan_activities where clan_name = 'the pax'
      `;
      assert.strictEqual(clan.length, news.length);
      assert.deepStrictEqual(
        yield* sql`select ids, quantities from player_items`,
        [{ ids: [BEAVER, TWISTED_BOW], quantities: [2, 2] }],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("doesn't bring back an item that a resync takes out", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const log = COLLECTION_LOG_ITEM_IDS.slice(0, 40);
      yield* sync({ items: itemsOf([...log, TWISTED_BOW]) });
      yield* sql`update accounts set force_resync_items = true`;
      yield* sync({ items: itemsOf(log), itemDeltas: { [TWISTED_BOW]: 1 } });
      const [saved] = yield* sql<{ ids: ReadonlyArray<number> }>`
        select ids from player_items
      `;
      assert.isFalse(saved?.ids.includes(TWISTED_BOW));
    }).pipe(onOwnDatabase),
  );
});

it.effect("what we remember of a player isn't used after a rename", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sync();
    // What we remember says 1,000,000 too, and that there is nothing to save.
    yield* sql`update accounts set username = 'Someone'`;
    yield* sql`update player_skills set xp = '{5}'`;
    yield* sync();
    assert.deepStrictEqual(yield* xpOf(), [1_000_000]);
  }).pipe(onOwnDatabase),
);

/**
 * Lets them all wait for the player, so none of them can be done early. Tests
 * have five connections, and this needs two itself.
 */
const atOnce = Effect.fnUntraced(function* <A, E, R>(
  times: number,
  work: Effect.Effect<A, E, R>,
) {
  const sql = yield* SqlClient.SqlClient;
  const isLocked = yield* Deferred.make<void>();
  const isDone = yield* Deferred.make<void>();
  const holding = yield* sql`
    select from accounts where id = ${ME} for no key update
  `.pipe(
    Effect.andThen(Deferred.succeed(isLocked, undefined)),
    Effect.andThen(Deferred.await(isDone)),
    sql.withTransaction,
    Effect.forkChild,
  );
  yield* Deferred.await(isLocked);
  const working = yield* Effect.forkChild(
    Effect.all(
      Array.from({ length: times }, () => work),
      { concurrency: "unbounded" },
    ),
  );
  yield* sql`
    select from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'
  `.pipe(Effect.repeat({ until: (waiting) => waiting.length === times }));
  yield* Deferred.succeed(isDone, undefined);
  yield* Fiber.join(holding);
  return yield* Fiber.join(working);
});

describe("syncs at the same moment", () => {
  it.effect("save and post the same news once", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      yield* sync({
        clan: CLAN,
        skills: { Attack: 13_000_000 },
        items: { [BEAVER]: 1 },
        killCounts: { zulrah: 499 },
      });
      const again = sync({
        clan: CLAN,
        skills: { Attack: 13_034_431 },
        items: { [TWISTED_BOW]: 1 },
        itemDeltas: { [BEAVER]: 1 },
        killCounts: { zulrah: 500 },
        username: "Renamed",
      });
      yield* atOnce(3, again);

      const news = yield* activities;
      assert.sameMembers(
        news.map(({ type }) => type),
        ["kc_milestone", "level_up", "new_item_obtained", "pet_obtained"],
      );
      assert.strictEqual(
        world.posted.flatMap(({ activities }) => activities).length,
        news.length,
      );
      const inClan = yield* sql`select from clan_activities`;
      assert.strictEqual(inClan.length, news.length);
      assert.deepStrictEqual(
        yield* sql`select old_name, new_name from name_changes`,
        [{ oldName: "Me", newName: "Renamed" }],
      );
      assert.deepStrictEqual(yield* sql`select quantities from player_items`, [
        { quantities: [2, 1] },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("make one profile", () =>
    Effect.gen(function* () {
      const answers = yield* Effect.all(
        Array.from({ length: 5 }, () => sync()),
        { concurrency: "unbounded" },
      );
      assert.strictEqual(answers.filter(({ created }) => created).length, 1);
      assert.strictEqual((yield* accountOf())?.username, "Me");
    }).pipe(onOwnDatabase),
  );

  it.effect("give a free name to one of two new players", () =>
    Effect.gen(function* () {
      yield* Effect.all([sync(), sync({ id: HOLDER })], {
        concurrency: "unbounded",
      });
      const both = [yield* accountOf(), yield* accountOf(HOLDER)];
      const waits = both.find((account) => account?.pendingUsername === "Me");
      const has = both.find((account) => account?.username === "Me");
      assert.isTrue(isPlaceholderUsername(waits?.username ?? ""));
      assert.isDefined(has);
    }).pipe(onOwnDatabase),
  );
});

describe("the last day", () => {
  const history = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql<{
      readonly month: string;
      readonly days: ReadonlyArray<number>;
      readonly metrics: ReadonlyArray<number>;
      readonly totals: ReadonlyArray<number>;
    }>`select month::text, days, metrics, totals from player_history`;
  });
  /** As if everything saved so far came in on this day. */
  const moveLastSyncTo = Effect.fnUntraced(function* (day: string) {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`
      update accounts set totals_day = ${day}, updated_at = ${`${day} 12:00`}
    `;
  });
  const reportKills = Effect.fnUntraced(function* (zulrah: number) {
    const bossRecords = yield* BossRecords;
    yield* asRequest(
      bossRecords.report(ME, { killCounts: { zulrah }, personalBests: {} }),
    );
  });
  const [ATTACK, ZULRAH] = [1, 173];

  it.effect("is kept as it ended, by the first sync of the next one", () =>
    Effect.gen(function* () {
      yield* sync({ killCounts: { zulrah: 5 } });
      yield* sync({ killCounts: { zulrah: 6 }, skills: { Attack: 1_100_000 } });
      // Today isn't over yet.
      assert.deepStrictEqual(yield* history, []);

      yield* moveLastSyncTo("2026-10-07");
      for (const zulrah of [9, 10]) {
        yield* sync({ killCounts: { zulrah }, skills: { Attack: 1_500_000 } });
      }
      assert.deepStrictEqual(yield* history, [
        {
          month: "2026-10-01",
          days: [7, 7],
          metrics: [ATTACK, ZULRAH],
          totals: [1_100_000, 6],
        },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect(
    "is the one of the last update, for a profile from before the history",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sync({ killCounts: { zulrah: 5 } });
        yield* sql`update accounts set totals_day = null, updated_at = '2026-10-07 23:59'`;
        yield* sql`update boss_records set highest_kill_counts = null`;
        yield* sync({ killCounts: { zulrah: 6 } });
        const [month] = yield* history;
        assert.deepStrictEqual(month?.days, [7, 7]);
        assert.deepStrictEqual(month?.totals, [1_000_000, 5]);
      }).pipe(onOwnDatabase),
  );

  it.effect("doesn't get kill counts that come in on their own later", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sync({ killCounts: { zulrah: 5 } });
      yield* moveLastSyncTo("2026-10-07");
      yield* reportKills(8);
      yield* reportKills(9);
      assert.deepStrictEqual((yield* history)[0]?.totals, [1_000_000, 5]);
      // They are no sync.
      assert.deepStrictEqual(
        yield* sql`select updated_at::date::text as day from accounts`,
        [{ day: "2026-10-07" }],
      );

      yield* moveLastSyncTo("2026-10-08");
      yield* sync({ killCounts: { zulrah: 9 } });
      assert.deepStrictEqual(yield* history, [
        {
          month: "2026-10-01",
          days: [7, 7, 8],
          metrics: [ATTACK, ZULRAH, ZULRAH],
          totals: [1_000_000, 5, 9],
        },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("doesn't move when someone edits their profile", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sync({ killCounts: { zulrah: 5 } });
      yield* moveLastSyncTo("2026-10-07");
      yield* sql`update accounts set updated_at = now()`;
      yield* sync({ killCounts: { zulrah: 6 } });
      assert.deepStrictEqual((yield* history)[0]?.days, [7, 7]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is kept once by two syncs at the same moment", () =>
    Effect.gen(function* () {
      yield* sync({ killCounts: { zulrah: 5 } });
      yield* moveLastSyncTo("2026-10-07");
      const next = sync({ killCounts: { zulrah: 9 } });
      yield* Effect.all([next, next], { concurrency: "unbounded" });
      assert.deepStrictEqual((yield* history)[0]?.totals, [1_000_000, 5]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is not worth a sync, when it can't be kept", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sync();
      yield* moveLastSyncTo("2026-10-07");
      yield* sql`alter table player_history rename to gone`;
      yield* sync({ skills: { Attack: 1_500_000 } });
      assert.deepStrictEqual(yield* xpOf(), [1_500_000]);
    }).pipe(onOwnDatabase),
  );

  it.effect("goes away with the profile", () =>
    Effect.gen(function* () {
      yield* sync();
      yield* moveLastSyncTo("2026-10-07");
      yield* sync();
      assert.strictEqual((yield* history).length, 1);
      const players = yield* Players;
      yield* asRequest(players.remove(ME));
      assert.deepStrictEqual(yield* history, []);
    }).pipe(onOwnDatabase),
  );
});

describe("a new name", () => {
  const changesOf = Effect.fnUntraced(function* (id = ME) {
    const sql = yield* SqlClient.SqlClient;
    const changes = yield* sql<{ readonly change: string }>`
      select old_name || ' > ' || new_name as change from name_changes
      where account_id = ${id} order by changed_at
    `;
    return changes.map(({ change }) => change);
  });
  const syncAs = (username: string, id = ME) => sync({ id, username });

  it.effect("is remembered once", () =>
    Effect.gen(function* () {
      for (const name of ["Me", "me", "Newer", "Newer", "Me"]) {
        yield* syncAs(name);
      }
      assert.deepStrictEqual(yield* changesOf(), ["me > Newer", "Newer > Me"]);
    }).pipe(onOwnDatabase),
  );

  it.effect("is remembered for a profile from before we kept track", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* syncAs("Me");
      yield* sql`update accounts set reported_name = null`;
      yield* syncAs("Newer");
      assert.deepStrictEqual(yield* changesOf(), ["Me > Newer"]);

      // Their last name was one that someone else still had.
      yield* sql`
        update accounts set reported_name = null, pending_username = 'Wanted'
      `;
      yield* syncAs("Newest");
      assert.deepStrictEqual(yield* changesOf(), [
        "Me > Newer",
        "Wanted > Newest",
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("isn't one after a name that we made up", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* syncAs("Me");
      yield* sql`
        update accounts set reported_name = null, username = ${placeholderUsername()}
      `;
      yield* syncAs("Back Again");
      assert.deepStrictEqual(yield* changesOf(), []);
    }).pipe(onOwnDatabase),
  );

  it.effect(
    "is remembered while someone else has it, and theirs after they lost it",
    () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* syncAs("Wanted", HOLDER);
        for (const name of ["Me", "Wanted", "Wanted"]) yield* syncAs(name);
        assert.strictEqual((yield* accountOf())?.pendingUsername, "Wanted");
        assert.deepStrictEqual(yield* changesOf(), ["Me > Wanted"]);

        // Too long ago now to still be theirs.
        yield* sql`
        update accounts set updated_at = now() - interval '60 days'
        where id = ${HOLDER}
      `;
        yield* syncAs("Wanted");
        assert.strictEqual((yield* accountOf())?.username, "Wanted");
        yield* syncAs("Back Again", HOLDER);
        assert.deepStrictEqual(yield* changesOf(), ["Me > Wanted"]);
        assert.deepStrictEqual(yield* changesOf(HOLDER), [
          "Wanted > Back Again",
        ]);
      }).pipe(onOwnDatabase),
  );

  it.effect("isn't taken by a sync that fails", () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* syncAs("Wanted", HOLDER);
      yield* syncAs("Me");
      yield* sql`
        update accounts set updated_at = now() - interval '60 days'
        where id = ${HOLDER}
      `;
      yield* sql`
        alter table accounts add constraint broken check (group_name <> 'broken')
      `;
      const failed = yield* Effect.exit(
        sync({ username: "Wanted", groupName: "broken" }),
      );
      assert.isTrue(failed._tag === "Failure");
      assert.strictEqual((yield* accountOf())?.username, "Me");
      assert.strictEqual((yield* accountOf(HOLDER))?.username, "Wanted");

      yield* syncAs("Wanted");
      assert.deepStrictEqual(yield* changesOf(), ["Me > Wanted"]);
    }).pipe(onOwnDatabase),
  );
});

describe("other sites", () => {
  /** Someone who stopped playing two days ago still has the name "Wanted". */
  const addIdleHolder = insert("accounts", {
    id: HOLDER,
    username: "Wanted",
    accountType: 0,
  }).pipe(
    Effect.andThen(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* sql`
          update accounts set updated_at = now() - interval '2 days'
          where id = ${HOLDER}
        `;
        yield* sql`
          insert into player_skills (account_id, xp) values (${HOLDER}, '{9000000}')
        `;
      }),
    ),
  );

  it.effect("are asked for kill counts when the plugin sends none", () =>
    Effect.gen(function* () {
      const world = yield* World;
      const sql = yield* SqlClient.SqlClient;
      world.hiscores = {
        skills: { Attack: 1_000_000 },
        kills: { Zulrah: 450 },
      };
      yield* sync({ killCounts: {} });
      assert.deepStrictEqual(
        yield* sql`select highest_kill_counts from boss_records`,
        [{ highestKillCounts: { Zulrah: 450 } }],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("settle whose name it is after the answer", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* addIdleHolder;
      yield* sync();
      world.hiscores = { skills: { Attack: 1_000_001 } };
      let meanwhile: unknown;
      yield* whenAsked(
        Effect.map(accountOf(), (account) => {
          meanwhile = account;
        }),
      );
      yield* sync({ username: "Wanted", skills: { Attack: 1_000_001 } });

      // All of the sync was saved while the hiscores still had to answer.
      assert.deepInclude(meanwhile, {
        username: "Me",
        pendingUsername: "Wanted",
      });
      assert.deepInclude(yield* accountOf(), {
        username: "Wanted",
        pendingUsername: null,
      });
      assert.notStrictEqual((yield* accountOf(HOLDER))?.username, "Wanted");
    }).pipe(onOwnDatabase),
  );

  it.effect("that are down leave a name where it is", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* addIdleHolder;
      world.hiscores = "down";
      yield* sync({ username: "Wanted" });
      assert.strictEqual(world.asked.length, 1);
      assert.strictEqual((yield* accountOf())?.pendingUsername, "Wanted");
      assert.strictEqual((yield* accountOf(HOLDER))?.username, "Wanted");
    }).pipe(onOwnDatabase),
  );

  it.effect("that answer late don't undo a newer name", () =>
    Effect.gen(function* () {
      const world = yield* World;
      yield* addIdleHolder;
      yield* sync();
      world.hiscores = { skills: { Attack: 1_000_000 } };
      yield* whenAsked(sync({ username: "Newer" }));
      yield* sync({ username: "Wanted" });
      assert.deepInclude(yield* accountOf(), {
        username: "Newer",
        pendingUsername: null,
      });
      assert.strictEqual((yield* accountOf(HOLDER))?.username, "Wanted");
    }).pipe(onOwnDatabase),
  );
});

it.effect("a ban stops a sync, and nothing is saved", () =>
  Effect.gen(function* () {
    yield* sync();
    yield* insert("bans", {
      accountId: ME,
      username: "Me",
      reason: "other",
    });
    const refused = yield* Effect.flip(sync({ clan: CLAN, ...KILLS }));
    assert.strictEqual(refused._tag, "Banned");
    assert.strictEqual((yield* accountOf())?.clanName, null);

    yield* insert("bans", {
      accountId: HOLDER,
      username: "New",
      reason: "other",
    });
    yield* Effect.flip(sync({ id: HOLDER, username: "New" }));
    assert.isUndefined(yield* accountOf(HOLDER));
  }).pipe(onOwnDatabase),
);
