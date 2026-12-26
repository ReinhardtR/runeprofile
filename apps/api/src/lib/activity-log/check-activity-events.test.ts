import { describe, expect, test } from "vitest";

import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_VARPS,
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  QuestState,
  getAchievementDiaryTierTaskCount,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTasksForAccount,
  getLevelXpThreshold,
} from "@runeprofile/runescape";

import {
  checkAchievementDiaryTierCompletedEvents,
  checkCombatAchievementEvents,
  checkCombatAchievementTaskCompletedEvents,
  checkCombatAchievementTierReachedEvents,
  checkDuplicatePetEvents,
  checkFirstPetEvents,
  checkLevelUpEvents,
  checkMaxedEvent,
  checkNewItemObtainedEvents,
  checkQuestCompletedEvents,
  checkXpMilestoneEvents,
  getCombatAchievementAccountForUpdate,
} from "~/lib/activity-log/check-activity-events";
import { ProfileUpdates } from "~/lib/profiles/get-profile-updates";

describe("LEVEL UP EVENTS", () => {
  const maxedSkillXp = getLevelXpThreshold(MAX_SKILL_LEVEL);
  test("milestone", () => {
    expect(
      checkLevelUpEvents([
        { name: "Attack", xp: maxedSkillXp, oldXp: 11805606 }, // 98 -> 99
        { name: "Strength", xp: maxedSkillXp, oldXp: 11805606 }, // 98 -> 99
      ]),
    ).toEqual([
      { type: "level_up", data: { name: "Attack", level: 99 } },
      { type: "level_up", data: { name: "Strength", level: 99 } },
    ]);
  });

  test("milestone skip", () => {
    expect(
      checkLevelUpEvents([
        { name: "Defence", xp: maxedSkillXp, oldXp: 0 }, // 1 -> 99
      ]),
    ).toEqual([{ type: "level_up", data: { name: "Defence", level: 99 } }]);
  });

  test("no milestone", () => {
    const skillUpdates: ProfileUpdates["skills"] = [
      { name: "Magic", xp: 100, oldXp: 83 }, // 1 -> 1
    ];
    expect(checkLevelUpEvents(skillUpdates)).toEqual([]);
  });

  test("should not generate level up event if old level is already at or above milestone", () => {
    expect(
      checkLevelUpEvents([
        { name: "Ranged", xp: maxedSkillXp, oldXp: 13034432 },
      ]), // 99 -> 99
    ).toEqual([]);
  });
});

describe("XP MILESTONE EVENTS", () => {
  test("xp milestone", () => {
    expect(
      checkXpMilestoneEvents([
        { name: "Attack", xp: 15_000_000, oldXp: 14_999_999 },
        { name: "Strength", xp: MAX_SKILL_XP, oldXp: 150_000_000 },
      ]),
    ).toEqual([
      { type: "xp_milestone", data: { name: "Attack", xp: 15_000_000 } },
      { type: "xp_milestone", data: { name: "Strength", xp: MAX_SKILL_XP } },
    ]);
  });

  test("no xp milestone", () => {
    expect(
      checkXpMilestoneEvents([
        { name: "Magic", xp: 14_999_999, oldXp: 9_000_000 },
      ]),
    ).toEqual([]);
  });

  test("should not generate xp milestone event if old xp is already at or above milestone", () => {
    expect(
      checkXpMilestoneEvents([
        { name: "Ranged", xp: 15_000_001, oldXp: 15_000_000 },
      ]),
    ).toEqual([]);
  });
});

describe("NEW ITEM OBTAINED EVENTS", () => {
  test("new items", () => {
    expect(
      checkNewItemObtainedEvents(
        [],
        [
          { id: 123, quantity: 1, oldQuantity: 0 },
          { id: 456, quantity: 5, oldQuantity: 0 },
        ],
      ),
    ).toEqual([
      { type: "new_item_obtained", data: { itemId: 123 } },
      { type: "new_item_obtained", data: { itemId: 456 } },
    ]);
  });

  test("old items", () => {
    expect(
      checkNewItemObtainedEvents(
        [],
        [
          { id: 123, quantity: 2, oldQuantity: 1 },
          { id: 789, quantity: 10, oldQuantity: 5 },
        ],
      ),
    ).toEqual([]);
  });

  test("no change", () => {
    expect(
      checkNewItemObtainedEvents(
        [],
        [
          { id: 123, quantity: 0, oldQuantity: 0 },
          { id: 456, quantity: 1, oldQuantity: 1 },
        ],
      ),
    ).toEqual([]);
  });

  test("ignore late clog init", () => {
    expect(
      checkNewItemObtainedEvents(
        [{ id: 1, quantity: 1 }],
        Array.from({ length: 20 }, (_, i) => ({
          id: i + 1,
          quantity: 1,
          oldQuantity: 0,
        })),
      ),
    ).toEqual([]);
  });
});

describe("ACHIEVEMENT DIARY TIER COMPLETED EVENTS", () => {
  test("completion", () => {
    expect(
      checkAchievementDiaryTierCompletedEvents([
        {
          areaId: 1,
          tier: 1,
          completedCount: getAchievementDiaryTierTaskCount(1, 1) ?? 0,
          oldCompletedCount: 3,
        },
        {
          areaId: 2,
          tier: 1,
          completedCount: getAchievementDiaryTierTaskCount(2, 1) ?? 0,
          oldCompletedCount: 4,
        },
      ]),
    ).toEqual([
      {
        type: "achievement_diary_tier_completed",
        data: { areaId: 1, tier: 1 },
      },
      {
        type: "achievement_diary_tier_completed",
        data: { areaId: 2, tier: 1 },
      },
    ]);
  });

  test("not completed", () => {
    expect(
      checkAchievementDiaryTierCompletedEvents([
        { areaId: 1, tier: 1, completedCount: 4, oldCompletedCount: 3 },
      ]),
    ).toEqual([]);
  });

  test("already completed", () => {
    expect(
      checkAchievementDiaryTierCompletedEvents([
        {
          areaId: 1,
          tier: 1,
          completedCount: getAchievementDiaryTierTaskCount(1, 1) ?? 0,
          oldCompletedCount: getAchievementDiaryTierTaskCount(1, 1) ?? 0,
        },
        {
          areaId: 1,
          tier: 2,
          completedCount: getAchievementDiaryTierTaskCount(1, 2) ?? 0,
          oldCompletedCount: getAchievementDiaryTierTaskCount(1, 2) ?? 0,
        },
      ]),
    ).toEqual([]);
  });
});

describe("QUEST COMPLETED EVENTS", () => {
  test("completion", () => {
    expect(
      checkQuestCompletedEvents([
        { id: 1, state: QuestState.FINISHED, oldState: QuestState.NOT_STARTED },
        {
          id: 3,
          state: QuestState.FINISHED,
          oldState: QuestState.IN_PROGRESS,
        },
      ]),
    ).toEqual([
      { type: "quest_completed", data: { questId: 1 } },
      { type: "quest_completed", data: { questId: 3 } },
    ]);
  });

  test("unknown quest id produces no event", () => {
    expect(
      checkQuestCompletedEvents([
        {
          // not a real quest id — e.g. a brand-new quest before data sync
          id: 999999,
          state: QuestState.FINISHED,
          oldState: QuestState.NOT_STARTED,
        },
      ]),
    ).toEqual([]);
  });

  test("not completed", () => {
    expect(
      checkQuestCompletedEvents([
        {
          id: 1,
          state: QuestState.NOT_STARTED,
          oldState: QuestState.NOT_STARTED,
        },
      ]),
    ).toEqual([]);
  });

  test("already completed", () => {
    expect(
      checkQuestCompletedEvents([
        {
          id: 1,
          state: QuestState.FINISHED,
          oldState: QuestState.FINISHED,
        },
        {
          id: 2,
          state: QuestState.FINISHED,
          oldState: QuestState.FINISHED,
        },
      ]),
    ).toEqual([]);
  });
});

describe("MAXED EVENT", () => {
  const maxedSkillXp = getLevelXpThreshold(MAX_SKILL_LEVEL);
  const level98Xp = getLevelXpThreshold(98);

  test("maxed", () => {
    expect(
      checkMaxedEvent(
        [
          { name: "Attack", xp: level98Xp },
          { name: "Hitpoints", xp: maxedSkillXp },
          { name: "Mining", xp: maxedSkillXp },
          { name: "Strength", xp: maxedSkillXp },
          { name: "Agility", xp: maxedSkillXp },
          { name: "Smithing", xp: maxedSkillXp },
          { name: "Defence", xp: maxedSkillXp },
          { name: "Herblore", xp: maxedSkillXp },
          { name: "Fishing", xp: maxedSkillXp },
          { name: "Ranged", xp: maxedSkillXp },
          { name: "Thieving", xp: maxedSkillXp },
          { name: "Cooking", xp: maxedSkillXp },
          { name: "Prayer", xp: maxedSkillXp },
          { name: "Crafting", xp: maxedSkillXp },
          { name: "Firemaking", xp: maxedSkillXp },
          { name: "Magic", xp: maxedSkillXp },
          { name: "Fletching", xp: maxedSkillXp },
          { name: "Woodcutting", xp: maxedSkillXp },
          { name: "Runecraft", xp: maxedSkillXp },
          { name: "Slayer", xp: maxedSkillXp },
          { name: "Farming", xp: maxedSkillXp },
          { name: "Construction", xp: maxedSkillXp },
          { name: "Hunter", xp: maxedSkillXp },
          { name: "Sailing", xp: maxedSkillXp },
        ],
        [
          {
            name: "Attack",
            xp: maxedSkillXp,
            oldXp: level98Xp,
          },
        ],
      ),
    ).toEqual({
      type: "maxed",
      data: {},
    });
  });

  test("not maxed - xp up", () => {
    expect(
      checkMaxedEvent(
        [
          { name: "Attack", xp: level98Xp },
          { name: "Hitpoints", xp: maxedSkillXp },
          { name: "Mining", xp: maxedSkillXp },
          { name: "Strength", xp: maxedSkillXp },
          { name: "Agility", xp: maxedSkillXp },
          { name: "Smithing", xp: maxedSkillXp },
          { name: "Defence", xp: maxedSkillXp },
          { name: "Herblore", xp: maxedSkillXp },
          { name: "Fishing", xp: maxedSkillXp },
          { name: "Ranged", xp: maxedSkillXp },
          { name: "Thieving", xp: maxedSkillXp },
          { name: "Cooking", xp: maxedSkillXp },
          { name: "Prayer", xp: maxedSkillXp },
          { name: "Crafting", xp: maxedSkillXp },
          { name: "Firemaking", xp: maxedSkillXp },
          { name: "Magic", xp: maxedSkillXp },
          { name: "Fletching", xp: maxedSkillXp },
          { name: "Woodcutting", xp: maxedSkillXp },
          { name: "Runecraft", xp: maxedSkillXp },
          { name: "Slayer", xp: maxedSkillXp },
          { name: "Farming", xp: maxedSkillXp },
          { name: "Construction", xp: maxedSkillXp },
          { name: "Hunter", xp: maxedSkillXp },
          { name: "Sailing", xp: maxedSkillXp },
        ],
        [
          {
            name: "Attack",
            xp: level98Xp + 1,
            oldXp: level98Xp,
          },
        ],
      ),
    ).toEqual(undefined);
  });

  test("not maxed - maxed skill", () => {
    expect(
      checkMaxedEvent(
        [
          { name: "Attack", xp: level98Xp },
          { name: "Hitpoints", xp: level98Xp },
          { name: "Mining", xp: maxedSkillXp },
          { name: "Strength", xp: maxedSkillXp },
          { name: "Agility", xp: maxedSkillXp },
          { name: "Smithing", xp: maxedSkillXp },
          { name: "Defence", xp: maxedSkillXp },
          { name: "Herblore", xp: maxedSkillXp },
          { name: "Fishing", xp: maxedSkillXp },
          { name: "Ranged", xp: maxedSkillXp },
          { name: "Thieving", xp: maxedSkillXp },
          { name: "Cooking", xp: maxedSkillXp },
          { name: "Prayer", xp: maxedSkillXp },
          { name: "Crafting", xp: maxedSkillXp },
          { name: "Firemaking", xp: maxedSkillXp },
          { name: "Magic", xp: maxedSkillXp },
          { name: "Fletching", xp: maxedSkillXp },
          { name: "Woodcutting", xp: maxedSkillXp },
          { name: "Runecraft", xp: maxedSkillXp },
          { name: "Slayer", xp: maxedSkillXp },
          { name: "Farming", xp: maxedSkillXp },
          { name: "Construction", xp: maxedSkillXp },
          { name: "Hunter", xp: maxedSkillXp },
          { name: "Sailing", xp: maxedSkillXp },
        ],
        [
          {
            name: "Attack",
            xp: maxedSkillXp,
            oldXp: level98Xp,
          },
        ],
      ),
    ).toEqual(undefined);
  });

  test("already maxed", () => {
    expect(
      checkMaxedEvent(
        [
          { name: "Attack", xp: maxedSkillXp },
          { name: "Hitpoints", xp: level98Xp },
          { name: "Mining", xp: maxedSkillXp },
          { name: "Strength", xp: maxedSkillXp },
          { name: "Agility", xp: maxedSkillXp },
          { name: "Smithing", xp: maxedSkillXp },
          { name: "Defence", xp: maxedSkillXp },
          { name: "Herblore", xp: maxedSkillXp },
          { name: "Fishing", xp: maxedSkillXp },
          { name: "Ranged", xp: maxedSkillXp },
          { name: "Thieving", xp: maxedSkillXp },
          { name: "Cooking", xp: maxedSkillXp },
          { name: "Prayer", xp: maxedSkillXp },
          { name: "Crafting", xp: maxedSkillXp },
          { name: "Firemaking", xp: maxedSkillXp },
          { name: "Magic", xp: maxedSkillXp },
          { name: "Fletching", xp: maxedSkillXp },
          { name: "Woodcutting", xp: maxedSkillXp },
          { name: "Runecraft", xp: maxedSkillXp },
          { name: "Slayer", xp: maxedSkillXp },
          { name: "Farming", xp: maxedSkillXp },
          { name: "Construction", xp: maxedSkillXp },
          { name: "Hunter", xp: maxedSkillXp },
          { name: "Sailing", xp: maxedSkillXp },
        ],
        [
          {
            name: "Attack",
            xp: maxedSkillXp + 1,
            oldXp: maxedSkillXp,
          },
        ],
      ),
    ).toEqual(undefined);
  });
});

describe("COMBAT ACHIEVEMENT TIER REACHED EVENTS", () => {
  test("should not fire when newVarps is null", () => {
    expect(
      checkCombatAchievementEvents({ newVarps: null, oldVarps: null }, []),
    ).toEqual([]);
  });

  test("should not fire when newVarps is null and oldVarps exist", () => {
    expect(
      checkCombatAchievementEvents(
        { newVarps: null, oldVarps: { "1": 123 } },
        [],
      ),
    ).toEqual([]);
  });

  test("should not fire when old and new varps decode to same tier", () => {
    const varps = { "4138": 0, "4139": 0, "4140": 0 };
    expect(checkCombatAchievementTierReachedEvents(varps, varps)).toEqual([]);
  });

  test("should not fire when points decrease (regression)", () => {
    expect(
      checkCombatAchievementTierReachedEvents(
        { "4138": 255, "4139": 255, "4140": 255 },
        { "4138": 0, "4139": 0, "4140": 0 },
      ),
    ).toEqual([]);
  });
});

// Builds a varp record where exactly the given task indices are completed.
function varpsFromIndices(indices: number[]): Record<string, number> {
  const varps: Record<string, number> = {};
  for (const index of indices) {
    const varpId = COMBAT_ACHIEVEMENT_VARPS[Math.floor(index / 32)];
    varps[String(varpId)] = (varps[String(varpId)] ?? 0) | (1 << (index % 32));
  }
  return varps;
}

describe("COMBAT ACHIEVEMENT TASK COMPLETED EVENTS", () => {
  test("fires one event per newly completed task", () => {
    const events = checkCombatAchievementTaskCompletedEvents(
      varpsFromIndices([0]),
      varpsFromIndices([0, 11, 15]),
    );
    expect(events).toEqual([
      {
        type: "combat_achievement_task_completed",
        data: { taskIndex: 11 },
      },
      {
        type: "combat_achievement_task_completed",
        data: { taskIndex: 15 },
      },
    ]);
  });

  test("does not fire when nothing changed", () => {
    const varps = varpsFromIndices([0, 11]);
    expect(checkCombatAchievementTaskCompletedEvents(varps, varps)).toEqual([]);
  });

  test("does not fire for tasks missing from the registry", () => {
    // One past the highest registered index — a bit Jagex hasn't assigned yet.
    const unregistered =
      Math.max(...COMBAT_ACHIEVEMENT_TASKS.map((t) => t.index)) + 1;
    // Sanity: the index must still be addressable within the varp range,
    // otherwise this test silently stops exercising the registry guard.
    expect(unregistered).toBeLessThan(COMBAT_ACHIEVEMENT_VARPS.length * 32);
    expect(
      checkCombatAchievementTaskCompletedEvents(
        {},
        varpsFromIndices([unregistered]),
      ),
    ).toEqual([]);
  });

  test("drops task events when a single update completes too many tasks", () => {
    const indices = Array.from({ length: 21 }, (_, i) => i);
    expect(
      checkCombatAchievementTaskCompletedEvents({}, varpsFromIndices(indices)),
    ).toEqual([]);
  });

  test("keeps task events at exactly the cap", () => {
    const indices = Array.from({ length: 20 }, (_, i) => i);
    const events = checkCombatAchievementTaskCompletedEvents(
      {},
      varpsFromIndices(indices),
    );
    expect(events).toHaveLength(20);
  });

  test("first update with varps emits no task events", () => {
    const events = checkCombatAchievementEvents(
      { oldVarps: null, newVarps: varpsFromIndices([0, 11, 15]) },
      [],
    );
    expect(
      events.filter((e) => e.type === "combat_achievement_task_completed"),
    ).toEqual([]);
  });

  test("tier-reached still fires when task events are capped away", () => {
    // Complete every Easy task in one update: far over the task-event cap,
    // but enough points to reach the Easy tier.
    const easyIndices = COMBAT_ACHIEVEMENT_TASKS.filter(
      (t) => t.tierId === 1,
    ).map((t) => t.index);
    const events = checkCombatAchievementEvents(
      { oldVarps: {}, newVarps: varpsFromIndices(easyIndices) },
      [],
    );
    expect(
      events.filter((e) => e.type === "combat_achievement_task_completed"),
    ).toEqual([]);
    expect(
      events.filter((e) => e.type === "combat_achievement_tier_reached"),
    ).toEqual([
      { type: "combat_achievement_tier_reached", data: { tierId: 1 } },
    ]);
  });
});

describe("GROUP IRONMAN COMBAT ACHIEVEMENT TIER EVENTS", () => {
  const gim = (gimGroupSize: number | null) => ({
    accountTypeId: 4,
    gimGroupSize,
  });

  test("fires when a GIM completes their last required task", () => {
    const account = gim(4);
    const required = getCombatAchievementTasksForAccount(account).map(
      (t) => t.index,
    );
    const lastGm = required.find(
      (i) => getCombatAchievementTaskByIndex(i)!.tierId === 6,
    )!;
    expect(
      checkCombatAchievementTierReachedEvents(
        varpsFromIndices(required.filter((i) => i !== lastGm)),
        varpsFromIndices(required),
        account,
      ),
    ).toEqual([
      { type: "combat_achievement_tier_reached", data: { tierId: 6 } },
    ]);
  });

  test("uses the reported group size over the stored one", () => {
    expect(
      getCombatAchievementAccountForUpdate({
        accountType: 4,
        gimGroupSize: 3,
        storedGimGroupSize: 4,
      }),
    ).toEqual(gim(3));
  });

  test("falls back to the stored group size when none was reported", () => {
    expect(
      getCombatAchievementAccountForUpdate({
        accountType: 4,
        gimGroupSize: undefined,
        storedGimGroupSize: 4,
      }),
    ).toEqual(gim(4));
  });

  test("a reported 0 isn't replaced by the stored group size", () => {
    expect(
      getCombatAchievementAccountForUpdate({
        accountType: 4,
        gimGroupSize: 0,
        storedGimGroupSize: 4,
      }),
    ).toEqual(gim(0));
  });
});

describe("PET EVENTS", () => {
  const BEAVER = 13322;
  const TWISTED_BOW = 20997;

  test("a first pet comes with its new item event", () => {
    const items = [
      { id: BEAVER, quantity: 1, oldQuantity: 0 },
      { id: TWISTED_BOW, quantity: 1, oldQuantity: 0 },
    ];
    expect(
      checkFirstPetEvents(checkNewItemObtainedEvents([], items), items),
    ).toEqual([{ type: "pet_obtained", data: { itemId: BEAVER, count: 1 } }]);
  });

  test("a new pet is a first pet, however many the log shows", () => {
    const items = [{ id: BEAVER, quantity: 3, oldQuantity: 0 }];
    expect(
      checkFirstPetEvents(checkNewItemObtainedEvents([], items), items),
    ).toEqual([{ type: "pet_obtained", data: { itemId: BEAVER, count: 1 } }]);
  });

  test("a count raised by reading the log is not a pet drop", () => {
    const items = [{ id: BEAVER, quantity: 2, oldQuantity: 1 }];
    expect(
      checkFirstPetEvents(checkNewItemObtainedEvents([], items), items),
    ).toEqual([]);
  });

  test("a live increase is a duplicate, for pets only", () => {
    expect(
      checkDuplicatePetEvents([
        { id: BEAVER, quantity: 3 },
        { id: TWISTED_BOW, quantity: 2 },
      ]),
    ).toEqual([{ type: "pet_obtained", data: { itemId: BEAVER, count: 3 } }]);
  });
});
