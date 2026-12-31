import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { getAchievementDiaryTierTaskCount } from "@runeprofile/runescape/achievement-diaries";
import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_VARPS,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTasksForAccount,
} from "@runeprofile/runescape/combat-achievements";
import {
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  SKILLS,
} from "@runeprofile/runescape/skills";
import { getLevelXpThreshold } from "@runeprofile/runescape/xp";

import type { ActivityType } from "./activity.ts";
import { activitiesIn, petsAmong } from "./progress-activities.ts";
import { type Changes, NO_PROGRESS, type Progress } from "./progress.ts";

const NORMAL = { accountTypeId: 0 };
const AT_99 = getLevelXpThreshold(MAX_SKILL_LEVEL);
const AT_98 = getLevelXpThreshold(98);
const BEAVER = 13322;
const TWISTED_BOW = 20997;

const activities = (
  changes: Partial<Changes>,
  {
    saved = {},
    account = NORMAL,
    areItemsReplaced = false,
  }: {
    saved?: Partial<Progress>;
    account?: Parameters<typeof activitiesIn>[2];
    areItemsReplaced?: boolean;
  } = {},
) =>
  activitiesIn(
    { ...NO_PROGRESS, ...saved },
    {
      diaryTiers: [],
      combatTiers: [],
      combatVarps: null,
      items: [],
      quests: [],
      skills: [],
      ...changes,
    },
    account,
    { areItemsReplaced },
  );

const ofType = (type: ActivityType, all: ReturnType<typeof activities>) =>
  all.filter((activity) => activity.type === type);

describe("skills", () => {
  const skill = (id: string, from: number, to: number) => ({ id, from, to });

  it("reach a level, the highest of those they passed", () => {
    assert.deepStrictEqual(
      activities({
        skills: [skill("Attack", AT_98, AT_99), skill("Defence", 0, AT_99)],
      }),
      [
        { type: "level_up", data: { name: "Attack", level: 99 } },
        { type: "level_up", data: { name: "Defence", level: 99 } },
      ],
    );
    assert.deepStrictEqual(
      activities({
        skills: [skill("Magic", 83, 100), skill("Ranged", AT_99, AT_99 + 1)],
      }),
      [],
    );
  });

  it("reach a round number of XP past 99", () => {
    assert.deepStrictEqual(
      activities({
        skills: [
          skill("Attack", 14_999_999, 15_000_000),
          skill("Strength", 150_000_000, MAX_SKILL_XP),
          skill("Ranged", 15_000_000, 15_000_001),
          skill("Prayer", AT_99, 14_999_999),
        ],
      }),
      [
        { type: "xp_milestone", data: { name: "Attack", xp: 15_000_000 } },
        { type: "xp_milestone", data: { name: "Strength", xp: MAX_SKILL_XP } },
      ],
    );
  });

  it("are maxed with the last 99", () => {
    const at = (xp: { readonly [skill: string]: number }) => ({
      skills: SKILLS.map((name) => ({ name, xp: xp[name] ?? AT_99 })),
    });
    const maxed = (saved: Partial<Progress>, to: number, from = AT_98) =>
      ofType(
        "maxed",
        activities({ skills: [skill("Attack", from, to)] }, { saved }),
      );

    assert.deepStrictEqual(maxed(at({ Attack: AT_98 }), AT_99), [
      { type: "maxed", data: {} },
    ]);
    assert.deepStrictEqual(maxed(at({ Attack: AT_98 }), AT_98 + 1), []);
    assert.deepStrictEqual(
      maxed(at({ Attack: AT_98, Hitpoints: AT_98 }), AT_99),
      [],
    );
    assert.deepStrictEqual(maxed(at({}), AT_99 + 1, AT_99), []);
  });
});

describe("items", () => {
  const items = (count: number) =>
    Array.makeBy(count, (i) => ({ id: i + 1, from: 0, to: 1 }));

  it("are new when there was none", () => {
    assert.deepStrictEqual(
      activities({
        items: [
          { id: 123, from: 0, to: 1 },
          { id: 456, from: 0, to: 5 },
          { id: 789, from: 1, to: 2 },
          { id: 790, from: 1, to: 0 },
        ],
      }),
      [
        { type: "new_item_obtained", data: { itemId: 123 } },
        { type: "new_item_obtained", data: { itemId: 456 } },
      ],
    );
  });

  it("aren't new when someone opened their log for the first time", () => {
    const some = (count: number) => ({
      items: items(count).map(({ id }) => ({ id: id + 100, quantity: 1 })),
    });
    assert.deepStrictEqual(
      activities({ items: items(11) }, { saved: some(9) }),
      [],
    );
    assert.lengthOf(activities({ items: items(10) }, { saved: some(9) }), 10);
    assert.lengthOf(activities({ items: items(11) }, { saved: some(10) }), 11);
  });

  it("aren't new when a resync replaced them", () => {
    assert.deepStrictEqual(
      activities({ items: items(1) }, { areItemsReplaced: true }),
      [],
    );
  });

  it("can be a first pet, however many the log has", () => {
    const pets = (from: number, to: number) =>
      ofType(
        "pet_obtained",
        activities({
          items: [
            { id: BEAVER, from, to },
            { id: TWISTED_BOW, from: 0, to: 1 },
          ],
        }),
      );
    const first = [
      { type: "pet_obtained" as const, data: { itemId: BEAVER, count: 1 } },
    ];
    assert.deepStrictEqual(pets(0, 1), first);
    assert.deepStrictEqual(pets(0, 3), first);
    assert.deepStrictEqual(pets(1, 2), []);
  });

  it("from loot can be a pet that someone had already", () => {
    assert.deepStrictEqual(
      petsAmong([
        { id: BEAVER, from: 2, to: 3 },
        { id: TWISTED_BOW, from: 1, to: 2 },
      ]),
      [{ type: "pet_obtained", data: { itemId: BEAVER, count: 3 } }],
    );
  });
});

describe("diary tiers", () => {
  it("are completed with the last task", () => {
    const all = (areaId: number, tier: number) =>
      getAchievementDiaryTierTaskCount(areaId, tier) ?? 0;
    assert.deepStrictEqual(
      activities({
        diaryTiers: [
          { id: 11, from: 3, to: all(1, 1) },
          { id: 21, from: 4, to: all(2, 1) },
          { id: 31, from: 3, to: 4 },
          { id: 12, from: all(1, 2), to: all(1, 2) },
        ],
      }),
      [
        {
          type: "achievement_diary_tier_completed",
          data: { areaId: 1, tier: 1 },
        },
        {
          type: "achievement_diary_tier_completed",
          data: { areaId: 2, tier: 1 },
        },
      ],
    );
  });
});

describe("quests", () => {
  it("are completed once", () => {
    assert.deepStrictEqual(
      activities({
        quests: [
          { id: 1, from: 0, to: 2 },
          { id: 3, from: 1, to: 2 },
          { id: 4, from: 0, to: 1 },
          { id: 5, from: 2, to: 2 },
          // One we don't know, and one that everyone got.
          { id: 999_999, from: 0, to: 2 },
          { id: 9643, from: 0, to: 2 },
        ],
      }),
      [
        { type: "quest_completed", data: { questId: 1 } },
        { type: "quest_completed", data: { questId: 3 } },
      ],
    );
  });
});

/** Varps with exactly these tasks done. */
const varpsOf = (tasks: ReadonlyArray<number>) => {
  const varps: Record<string, number> = Object.fromEntries(
    COMBAT_ACHIEVEMENT_VARPS.map((id) => [id, 0]),
  );
  for (const task of tasks) {
    const id = String(COMBAT_ACHIEVEMENT_VARPS[Math.floor(task / 32)]);
    varps[id] = (varps[id] ?? 0) | (1 << (task % 32));
  }
  return varps;
};

describe("combat achievements", () => {
  const combat = (
    before: ReadonlyArray<number> | null,
    now: ReadonlyArray<number>,
    options: Parameters<typeof activities>[1] = {},
  ) =>
    activities(
      { combatVarps: varpsOf(now) },
      {
        ...options,
        saved: {
          combatAchievementVarps: before && varpsOf(before),
          ...options.saved,
        },
      },
    );
  const task = (taskIndex: number) => ({
    type: "combat_achievement_task_completed" as const,
    data: { taskIndex },
  });
  const tier = (tierId: number) => ({
    type: "combat_achievement_tier_reached" as const,
    data: { tierId },
  });
  const easy = COMBAT_ACHIEVEMENT_TASKS.filter(
    ({ tierId }) => tierId === 1,
  ).map(({ index }) => index);

  it("are tasks that weren't done before", () => {
    assert.deepStrictEqual(combat([0], [0, 11, 15]), [task(11), task(15)]);
    assert.deepStrictEqual(combat([0, 11], [0]), []);
  });

  it("don't include tasks that we don't know yet", () => {
    const unknown =
      Math.max(...COMBAT_ACHIEVEMENT_TASKS.map(({ index }) => index)) + 1;
    assert.isBelow(unknown, COMBAT_ACHIEVEMENT_VARPS.length * 32);
    assert.deepStrictEqual(combat([], [unknown]), []);
  });

  it("don't list the tasks of someone who was away", () => {
    assert.lengthOf(
      ofType(
        "combat_achievement_task_completed",
        combat([], Array.range(0, 19)),
      ),
      20,
    );
    assert.deepStrictEqual(
      ofType(
        "combat_achievement_task_completed",
        combat([], Array.range(0, 20)),
      ),
      [],
    );
  });

  it("reach a tier, also when there are too many tasks to list", () => {
    assert.deepStrictEqual(combat([], easy), [tier(1)]);
    assert.deepStrictEqual(combat(easy, []), []);
  });

  it("only list the tier the first time", () => {
    assert.deepStrictEqual(combat(null, [0, 11, 15]), []);
    assert.deepStrictEqual(combat(null, easy), [tier(1)]);
  });

  it("only list the tier when the saved varps are empty", () => {
    const saved = { combatAchievementVarps: {} };
    assert.deepStrictEqual(combat(null, [0, 11, 15], { saved }), []);
    assert.deepStrictEqual(combat(null, easy, { saved }), [tier(1)]);
  });

  it("don't reach a tier again that an older plugin told us of", () => {
    const saved = {
      combatAchievementTiers: [{ id: 1, completedCount: easy.length }],
    };
    assert.deepStrictEqual(combat(null, easy, { saved }), []);
  });

  it("need fewer tasks in a small group", () => {
    const account = { accountTypeId: 4, gimGroupSize: 4 };
    const needed = getCombatAchievementTasksForAccount(account).map(
      ({ index }) => index,
    );
    const last = needed.find(
      (index) => getCombatAchievementTaskByIndex(index)?.tierId === 6,
    );
    const before = needed.filter((index) => index !== last);
    assert.deepStrictEqual(
      ofType(
        "combat_achievement_tier_reached",
        combat(before, needed, { account }),
      ),
      [tier(6)],
    );
  });
});
