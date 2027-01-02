import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TestClock } from "effect/testing";

import {
  AccountNotFound,
  Banned,
  CollectionLogPageNotFound,
} from "@runeprofile/contract/site/errors";
import { Postgres, insert } from "@runeprofile/database/testing";
import { AccountId } from "@runeprofile/domain/account";
import { toDayNumber } from "@runeprofile/domain/gains";
import { xpListOf } from "@runeprofile/domain/player-state";
import { SKILLS } from "@runeprofile/runescape/skills";

import {
  accountIdOf,
  insertActivity,
  insertClan,
  insertMember,
  insertStaff,
  uuid,
} from "../testing/rows.ts";
import { Profiles } from "./profiles.ts";

const TestLayer = Layer.provideMerge(Profiles.layer, Postgres.layer);
const onOwnDatabase = Effect.provide(TestLayer);

const PET_SNAKELING = 12921;
const TWISTED_BOW = 20997;

const NOW = "2026-12-26 12:00:00";
const startAt = TestClock.setTime(Date.UTC(2026, 11, 26, 12));

describe("the profile of a player", () => {
  it.effect("is found by a name in any capitals", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice", { groupName: "The Duo", gimGroupSize: 2 });
      const profiles = yield* Profiles;

      const profile = yield* profiles.get("aLICE");
      assert.strictEqual(profile.username, "Alice");
      assert.deepStrictEqual(profile.clan, {
        name: "The Pax",
        rank: 1,
        icon: 1,
        title: "Member",
      });
      assert.notInclude(JSON.stringify(profile), accountIdOf("Alice"));

      const error = yield* Effect.flip(profiles.get("Bob"));
      assert.instanceOf(error, AccountNotFound);
    }).pipe(onOwnDatabase),
  );

  it.effect("is empty when we know nothing yet", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice", { clanTitle: null });
      const profiles = yield* Profiles;

      const profile = yield* profiles.get("Alice");
      assert.isNull(profile.clan);
      assert.isNull(profile.perks);
      assert.isNull(profile.combatAchievementVarps);
      assert.isNull(profile.totalCombatAchievementPoints);
      for (const list of [
        profile.skills,
        profile.quests,
        profile.items,
        profile.achievementDiaryTiers,
        profile.combatAchievementTiers,
        profile.nonHiscoreKillCounts,
        profile.personalBests,
        profile.personalBestTables,
        profile.recentItems,
        profile.recentActivities,
      ]) {
        assert.deepStrictEqual(list, []);
      }
    }).pipe(onOwnDatabase),
  );

  it.effect("has their times and kill counts, without made up names", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insert("boss_records", {
        accountId: accountIdOf("Alice"),
        killCounts: { zulrah: 10, "hunter rumours": 1204, "made up kc": 7 },
        personalBests: {
          zulrah: 45.6,
          "theatre of blood 3 players": 1018.8,
          "some made up boss": 4.2,
        },
      });
      const profiles = yield* Profiles;

      const profile = yield* profiles.get("Alice");
      assert.deepStrictEqual(profile.personalBests, [
        { page: "Zulrah", label: "Personal Best", seconds: 45.6, extra: false },
      ]);
      assert.deepStrictEqual(profile.personalBestTables, [
        {
          page: "Theatre of Blood",
          columns: ["Normal"],
          rows: [
            { label: "Any size", seconds: [1018.8] },
            { label: "3", seconds: [1018.8] },
          ],
        },
      ]);
      assert.deepStrictEqual(profile.nonHiscoreKillCounts, [
        { page: "Hunter Guild", label: "Rumours Completed", count: 1204 },
      ]);
      assert.notInclude(JSON.stringify(profile), "made up");
    }).pipe(onOwnDatabase),
  );

  it.effect("shows the newest activities, and items by themselves", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("Bob");
      for (let i = 1; i <= 15; i++) {
        yield* insertActivity({
          id: uuid(i),
          by: "Alice",
          at: `2026-12-01 00:00:${String(i).padStart(2, "0")}`,
          type: "level_up",
          data: { name: "Attack", level: i },
        });
      }
      yield* insertActivity({
        id: uuid(20),
        by: "Alice",
        at: "2026-12-02 00:00:00",
        type: "new_item_obtained",
        data: { itemId: PET_SNAKELING },
      });
      yield* insertActivity({
        id: uuid(21),
        by: "Alice",
        at: "2026-12-03 00:00:00",
        type: "from the future",
        data: {},
      });
      yield* insertActivity({
        id: uuid(22),
        by: "Bob",
        at: "2026-12-04 00:00:00",
        type: "maxed",
        data: {},
      });
      const profiles = yield* Profiles;

      const { recentItems, recentActivities } = yield* profiles.get("Alice");
      assert.deepStrictEqual(recentItems, [
        {
          type: "new_item_obtained",
          data: { itemId: PET_SNAKELING },
          createdAt: "2026-12-02 00:00:00",
        },
      ]);
      assert.deepStrictEqual(
        recentActivities.map(({ data }) => data),
        Array.from({ length: 11 }, (_, i) => ({
          name: "Attack",
          level: 15 - i,
        })),
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("has the items of one sync in a fixed order", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      for (const n of [2, 3, 1]) {
        yield* insertActivity({
          id: uuid(n),
          by: "Alice",
          at: "2026-12-02 00:00:00",
          type: "new_item_obtained",
          data: { itemId: n },
        });
      }
      const profiles = yield* Profiles;
      const { recentItems } = yield* profiles.get("Alice");
      assert.deepStrictEqual(
        recentItems.map(({ data }) => data.itemId),
        [3, 2, 1],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("counts the combat tiers of old plugins, without points", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insert("combat_achievement_tiers", [
        { accountId: accountIdOf("Alice"), id: 2, completedCount: 3 },
        { accountId: accountIdOf("Alice"), id: 1, completedCount: 5 },
      ]);
      const profiles = yield* Profiles;

      const profile = yield* profiles.get("Alice");
      assert.deepStrictEqual(
        profile.combatAchievementTiers.map((tier) => [
          tier.name,
          tier.completedCount,
        ]),
        [
          ["Easy", 5],
          ["Medium", 3],
        ],
      );
      assert.isNull(profile.totalCombatAchievementPoints);
    }).pipe(onOwnDatabase),
  );

  it.effect("warns once someone else plays with the name", () =>
    Effect.gen(function* () {
      yield* startAt;
      const longAgo = "2026-12-20 12:00:00";
      yield* insertMember("Alice", { updatedAt: longAgo });
      yield* insertMember("Active", { updatedAt: "2026-12-25 12:00:01" });
      yield* insertMember("Nobody", { updatedAt: longAgo });
      yield* insertMember("Newer", { updatedAt: "2026-12-22 12:00:00" });
      const claim = (by: string, name: string, updatedAt: string) =>
        insertMember(by, { pendingUsername: name, updatedAt });
      yield* claim("one", "ALICE", NOW);
      yield* claim("two", "Active", NOW);
      yield* claim("three", "Newer", longAgo);
      const profiles = yield* Profiles;

      const contested = (name: string) =>
        Effect.map(profiles.get(name), ({ nameContested }) => nameContested);
      assert.isTrue(yield* contested("Alice"));
      assert.isFalse(yield* contested("Active"));
      assert.isFalse(yield* contested("Nobody"));
      assert.isFalse(yield* contested("Newer"));
    }).pipe(onOwnDatabase),
  );
});

describe("search", () => {
  const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");

  it.effect("finds names that start with it", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insertMember("al_b");
      yield* insertMember("ALB");
      yield* insertMember("Bob");
      yield* insertMember("Alcheat");
      yield* insert("bans", {
        accountId: accountIdOf("Alcheat"),
        username: "Alcheat",
        reason: "Cheating",
      });
      const profiles = yield* Profiles;

      const find = (start: string) =>
        Effect.map(profiles.search(start), (found) =>
          found.map(({ username }) => username),
        );
      assert.sameMembers([...(yield* find("AL"))], ["Alice", "al_b", "ALB"]);
      assert.deepStrictEqual(yield* find("al_"), ["al_b"]);
      assert.deepStrictEqual(yield* find("%"), []);
      assert.deepStrictEqual(yield* find("\\"), []);
      assert.deepStrictEqual(yield* find(""), []);
    }).pipe(onOwnDatabase),
  );

  it.effect("tells who they are, and nothing that isn't public", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice", { groupName: "The Duo" });
      yield* insertMember("Alone", { clanTitle: null });
      yield* insert("player_skills", {
        accountId: accountIdOf("Alice"),
        xp: xpListOf([{ name: "Attack", xp: 13_034_431 }]),
      });
      const profiles = yield* Profiles;

      const accountType = { id: 0, key: "normal", name: "Normal" };
      assert.deepStrictEqual(yield* profiles.search("al"), [
        {
          username: "Alice",
          accountType,
          perks: null,
          clanName: "The Pax",
          totalLevel: SKILLS.length - 1 + 99,
        },
        {
          username: "Alone",
          accountType,
          perks: null,
          clanName: null,
          totalLevel: null,
        },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("keeps names out that we made up", () =>
    Effect.gen(function* () {
      // They come before the others, and don't take their place.
      for (let i = 10; i < 31; i++) yield* insertMember(`archive_0a1b2c${i}`);
      yield* insertMember("Archivist");
      const profiles = yield* Profiles;
      const found = yield* profiles.search("archi");
      assert.deepStrictEqual(
        found.map(({ username }) => username),
        ["Archivist"],
      );
    }).pipe(onOwnDatabase),
  );

  it.effect("finds who supports us after many others", () =>
    Effect.gen(function* () {
      const names = ["Ann", ...LETTERS.map((letter) => `Ann ${letter}`)];
      for (const name of names) yield* insertMember(name);
      const supporters = {
        "Ann zoe": { isEarlySupporter: true },
        "Ann zz": { patreonTier: "supporter" },
        "Ann quit": { cosmetics: { nameEffect: "gold" } },
        "Ann with a clan": { hasFreeClanPerks: true },
      };
      for (const [name, columns] of Object.entries(supporters)) {
        yield* insertMember(name);
        yield* insert("supporters", {
          accountId: accountIdOf(name),
          ...columns,
        });
      }
      const profiles = yield* Profiles;

      const search = (typed: string) =>
        Effect.map(profiles.search(typed), (found) =>
          found.map(({ username }) => username),
        );
      const others = names.slice(1, 18);
      const supporting = ["Ann zoe", "Ann zz"];
      assert.deepStrictEqual(yield* search("an"), [
        ...supporting,
        "Ann",
        ...others,
      ]);
      assert.deepStrictEqual(yield* search("ann"), [
        "Ann",
        ...supporting,
        ...others,
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("stops at twenty", () =>
    Effect.gen(function* () {
      for (const letter of LETTERS) yield* insertMember(`Alice ${letter}`);
      const profiles = yield* Profiles;
      assert.lengthOf(yield* profiles.search("alice"), 20);
    }).pipe(onOwnDatabase),
  );
});

describe("what the plugin knows of an account", () => {
  it.effect("says who may customize the page of the clan", () =>
    Effect.gen(function* () {
      yield* insertMember("Owner", { clanRank: 126 });
      yield* insertMember("Member");
      yield* insertMember("Staff");
      yield* insertMember("Former staff", { clanName: "Other" });
      const clanId = yield* insertClan();
      yield* insertStaff("Staff", clanId);
      yield* insertStaff("Former staff", clanId);
      yield* insertMember("Alone", { clanName: null, clanRank: 126 });
      const profiles = yield* Profiles;

      const canCustomize = (username: string) =>
        Effect.map(
          profiles.accountInfo(accountIdOf(username)),
          (account) => account.canCustomizeClan,
        );
      assert.isTrue(yield* canCustomize("Owner"));
      assert.isTrue(yield* canCustomize("Staff"));
      assert.isFalse(yield* canCustomize("Former staff"));
      assert.isFalse(yield* canCustomize("Member"));
      assert.isFalse(yield* canCustomize("Alone"));
      const sql = yield* SqlClient.SqlClient;
      yield* sql`update clans set blocked_at = now()`;
      assert.isFalse(yield* canCustomize("Staff"));
    }).pipe(onOwnDatabase),
  );

  it.effect("is nothing for someone who is banned", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      yield* insert(
        "bans",
        ["Alice", "Never seen"].map((username) => ({
          accountId: accountIdOf(username),
          username,
          reason: "Cheating",
        })),
      );
      const profiles = yield* Profiles;

      const failure = (id: AccountId) => Effect.flip(profiles.accountInfo(id));
      assert.instanceOf(yield* failure(accountIdOf("Alice")), Banned);
      assert.instanceOf(yield* failure(accountIdOf("Never seen")), Banned);
      assert.instanceOf(yield* failure(accountIdOf("Bob")), AccountNotFound);
    }).pipe(onOwnDatabase),
  );
});

describe("progress", () => {
  it.effect("has gains, new items and what happened", () =>
    Effect.gen(function* () {
      yield* startAt;
      const accountId = accountIdOf("Alice");
      yield* insertMember("Alice", {
        createdAt: "2026-01-01 00:00:00",
        updatedAt: NOW,
        totalsDay: "2026-12-26",
      });
      yield* insert("player_skills", { accountId, xp: [5_000_000] });
      yield* insert("player_items", {
        accountId,
        ids: [PET_SNAKELING],
        quantities: [1],
        loggedAt: ["2026-12-20 10:00:00"],
      });
      yield* insert("player_history", [
        {
          accountId,
          month: "2026-12-01",
          days: [10, 20],
          metrics: [1, 1],
          totals: [4_000_000, 4_500_000],
        },
        {
          accountId,
          month: "2026-11-01",
          days: [30],
          metrics: [1],
          totals: [3_000_000],
        },
      ]);
      const activity = { by: "Alice", at: "2026-12-20 10:00:00" };
      yield* insertActivity({
        ...activity,
        id: uuid(1),
        type: "valuable_drop",
        data: { itemId: TWISTED_BOW, value: 1 },
      });
      yield* insertActivity({
        ...activity,
        id: uuid(2),
        type: "new_item_obtained",
        data: { itemId: PET_SNAKELING },
      });
      const profiles = yield* Profiles;

      const progress = yield* profiles.progress("alice");
      const day = toDayNumber("2026-12-20");
      assert.strictEqual(progress.today, toDayNumber(NOW));
      assert.strictEqual(progress.trackedSince, toDayNumber("2026-11-30"));
      assert.deepStrictEqual(
        progress.skills.map(({ gains }) => gains),
        [
          [
            [toDayNumber("2026-12-10"), 1_000_000],
            [day, 500_000],
            [toDayNumber(NOW), 500_000],
          ],
        ],
      );
      assert.deepStrictEqual(progress.collectionLog, [
        { day, isOld: false, itemIds: [PET_SNAKELING] },
      ]);
      assert.deepStrictEqual(progress.events, [
        {
          day,
          type: "valuable_drop",
          data: { itemId: TWISTED_BOW, value: 1 },
          itemName: "Twisted bow",
        },
      ]);
      assert.notInclude(JSON.stringify(progress), accountId);

      const error = yield* Effect.flip(profiles.progress("Bob"));
      assert.instanceOf(error, AccountNotFound);
    }).pipe(onOwnDatabase),
  );
});

describe("a page of the collection log", () => {
  it.effect("has what the plugin reported", () =>
    Effect.gen(function* () {
      const accountId = accountIdOf("Alice");
      yield* insertMember("Alice");
      yield* insert("player_items", {
        accountId,
        ids: [PET_SNAKELING],
        quantities: [2],
        loggedAt: [NOW],
      });
      yield* insert("boss_records", {
        accountId,
        killCounts: { zulrah: 1234 },
        personalBests: { zulrah: 54 },
      });
      const profiles = yield* Profiles;

      const page = yield* profiles.collectionLogPage("alice", "zulrah");
      assert.strictEqual(page.name, "Zulrah");
      assert.deepInclude(page.items, { id: PET_SNAKELING, quantity: 2 });
      assert.deepStrictEqual(page.counters, [
        { label: "Zulrah kills", shortLabel: "KC", type: "kc", value: 1234 },
        { label: "Personal Best", shortLabel: "PB", type: "pb", value: 54 },
      ]);
    }).pipe(onOwnDatabase),
  );

  it.effect("needs a page and a player that exist", () =>
    Effect.gen(function* () {
      yield* insertMember("Alice");
      const profiles = yield* Profiles;

      assert.instanceOf(
        yield* Effect.flip(profiles.collectionLogPage("Alice", "nope")),
        CollectionLogPageNotFound,
      );
      assert.instanceOf(
        yield* Effect.flip(profiles.collectionLogPage("Bob", "zulrah")),
        AccountNotFound,
      );
    }).pipe(onOwnDatabase),
  );
});

it.effect("every part is the same as in all of it", () =>
  Effect.gen(function* () {
    const accountId = accountIdOf("Alice");
    yield* insertMember("Alice", { accountType: 4, gimGroupSize: 3 });
    yield* insert("player_skills", { accountId, xp: [100, -1, 300] });
    yield* insert("player_quests", { accountId, started: [10], finished: [6] });
    yield* insert("player_diaries", { accountId, tiers: [11], counts: [4] });
    yield* insert("combat_achievement_varps", {
      accountId,
      varps: { "3116": 3 },
    });
    yield* insert("boss_records", {
      accountId,
      killCounts: { zulrah: 5 },
      personalBests: { zulrah: 50 },
    });
    yield* insert("player_items", {
      accountId,
      ids: [PET_SNAKELING],
      quantities: [1],
      loggedAt: [NOW],
    });
    const profiles = yield* Profiles;

    const all = yield* profiles.savedPlayer("alice");
    const parts = {
      ...(yield* profiles.skills("alice")),
      ...(yield* profiles.quests("alice")),
      ...(yield* profiles.diaries("alice")),
      ...(yield* profiles.combatAchievements("alice")),
      ...(yield* profiles.collectionLog("alice")),
      ...(yield* profiles.records("alice")),
    };
    assert.deepStrictEqual(parts, {
      accountType: all.accountType,
      gimGroupSize: 3,
      xp: [100, -1, 300],
      quests: { started: [10], finished: [6] },
      diaries: { tiers: [11], counts: [4] },
      combatAchievements: { varps: { "3116": 3 }, tiers: [] },
      items: all.items,
      records: { killCounts: { zulrah: 5 }, personalBests: { zulrah: 50 } },
    });
    assert.deepInclude(all, parts);
  }).pipe(onOwnDatabase),
);
