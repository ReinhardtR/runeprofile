import { describe, expect, test } from "vitest";

import {
  COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
  DEFAULT_COLLECTION_LOG_QUANTITY_CAP,
  MAX_COLLECTION_LOG_QUANTITY,
  UNCAPPED_COLLECTION_LOG_ITEM_IDS,
} from "@runeprofile/runescape";

import {
  MAX_ITEM_DELTA,
  getAchievementDiaryTierUpdates,
  getCombatAchievementTierUpdates,
  getItemDeltaUpdates,
  getItemUpdates,
  getQuestUpdates,
  getSkillUpdates,
  normalizeGimGroupSize,
} from "~/lib/profiles/get-profile-updates";

describe("ACHIEVEMENT DIARY TIERS", () => {
  test("no changes", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          {
            areaId: 1,
            tierIndex: 0,
            completedCount: 1,
          },
        ],
        oldData: [
          {
            areaId: 1,
            tierIndex: 0,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("no progress", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          {
            areaId: 1,
            tierIndex: 0,
            completedCount: 0,
          },
        ],
        oldData: [],
      }),
    ).toEqual([]);
  });

  test("progress", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          { areaId: 0, tierIndex: 0, completedCount: 1 },
          { areaId: 1, tierIndex: 1, completedCount: 2 },
        ],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 1,
            tierIndex: 1,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([
      {
        areaId: 1,
        tier: 1,
        completedCount: 2,
        oldCompletedCount: 1,
      },
    ]);
  });

  test("new area", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          { areaId: 0, tierIndex: 0, completedCount: 1 },
          { areaId: 1, tierIndex: 1, completedCount: 1 },
          { areaId: 2, tierIndex: 2, completedCount: 1 },
        ],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 1,
            tierIndex: 1,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([
      {
        areaId: 2,
        tier: 2,
        completedCount: 1,
        oldCompletedCount: 0,
      },
    ]);
  });

  test("unknown area", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          { areaId: 0, tierIndex: 0, completedCount: 1 },
          { areaId: 1, tierIndex: 1, completedCount: 1 },
          { areaId: 100, tierIndex: 2, completedCount: 1 },
        ],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 1,
            tierIndex: 1,
            completedCount: 1,
          },
          {
            areaId: 2,
            tierIndex: 2,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("unknown tier", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [
          { areaId: 0, tierIndex: 0, completedCount: 1 },
          { areaId: 1, tierIndex: 100, completedCount: 1 },
        ],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 1,
            tierIndex: 1,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("missing area", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 1 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 1,
            tierIndex: 0,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("missing tier", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 1 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 1,
          },
          {
            areaId: 0,
            tierIndex: 1,
            completedCount: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("regress with forceResync", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 1 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 3,
          },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        areaId: 0,
        tier: 0,
        completedCount: 1,
        oldCompletedCount: 3,
      },
    ]);
  });

  test("regress blocked without forceResync", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 1 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 3,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("resync to zero corrects corrupt data", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 0 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 3,
          },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        areaId: 0,
        tier: 0,
        completedCount: 0,
        oldCompletedCount: 3,
      },
    ]);
  });

  test("zero still skipped without forceResync", () => {
    expect(
      getAchievementDiaryTierUpdates({
        newData: [{ areaId: 0, tierIndex: 0, completedCount: 0 }],
        oldData: [
          {
            areaId: 0,
            tierIndex: 0,
            completedCount: 3,
          },
        ],
      }),
    ).toEqual([]);
  });
});

describe("COMBAT ACHIEVEMENT TIERS", () => {
  test("no changes", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1 },
        oldData: [{ id: 1, completedCount: 1 }],
      }),
    ).toEqual([]);
  });

  test("no progress", () => {
    expect(
      getCombatAchievementTierUpdates({ newData: { 1: 0 }, oldData: [] }),
    ).toEqual([]);
  });

  test("progress", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1, 2: 2 },
        oldData: [
          { id: 1, completedCount: 1 },
          { id: 2, completedCount: 1 },
        ],
      }),
    ).toEqual([
      {
        id: 2,
        completedCount: 2,
        oldCompletedCount: 1,
      },
    ]);
  });

  test("new tier", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1, 2: 1, 3: 1 },
        oldData: [
          { id: 1, completedCount: 1 },
          { id: 2, completedCount: 1 },
        ],
      }),
    ).toEqual([
      {
        id: 3,
        completedCount: 1,
        oldCompletedCount: 0,
      },
    ]);
  });

  test("unknown tier", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1, 2: 1, 0: 1 },
        oldData: [
          { id: 1, completedCount: 1 },
          { id: 2, completedCount: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("missing tier", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1, 2: 1 },
        oldData: [
          { id: 1, completedCount: 1 },
          { id: 2, completedCount: 1 },
          { id: 3, completedCount: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("regress with forceResync", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1 },
        oldData: [{ id: 1, completedCount: 5 }],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 1,
        completedCount: 1,
        oldCompletedCount: 5,
      },
    ]);
  });

  test("regress blocked without forceResync", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 1 },
        oldData: [{ id: 1, completedCount: 5 }],
      }),
    ).toEqual([]);
  });

  test("resync to zero corrects corrupt data", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 0 },
        oldData: [{ id: 1, completedCount: 5 }],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 1,
        completedCount: 0,
        oldCompletedCount: 5,
      },
    ]);
  });

  test("zero still skipped without forceResync", () => {
    expect(
      getCombatAchievementTierUpdates({
        newData: { 1: 0 },
        oldData: [{ id: 1, completedCount: 5 }],
      }),
    ).toEqual([]);
  });
});

describe("ITEMS", () => {
  test("no changes", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1 },
        oldData: [{ id: 1249, quantity: 1 }],
      }),
    ).toEqual([]);
  });

  test("no progress", () => {
    expect(getItemUpdates({ newData: { 1249: 0 }, oldData: [] })).toEqual([]);
  });

  test("partial payload cannot lower a quantity", () => {
    expect(
      getItemUpdates({
        newData: { 2366: 1 },
        oldData: [{ id: 2366, quantity: 5 }],
      }),
    ).toEqual([]);
  });

  test("full payload lowers a quantity", () => {
    expect(
      getItemUpdates({
        newData: { 2366: 1 },
        oldData: [{ id: 2366, quantity: 5 }],
        isFullPayload: true,
      }),
    ).toEqual([
      {
        id: 2366,
        quantity: 1,
        oldQuantity: 5,
      },
    ]);
  });

  test("progress", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 2 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
        ],
      }),
    ).toEqual([
      {
        id: 2366,
        quantity: 2,
        oldQuantity: 1,
      },
    ]);
  });

  test("new item", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 1, 2577: 1 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
        ],
      }),
    ).toEqual([
      {
        id: 2577,
        quantity: 1,
        oldQuantity: 0,
      },
    ]);
  });

  test("unknown item", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 1, 0: 1 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("missing item", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 1 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
          { id: 2577, quantity: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("force resync deletes missing items", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 2366,
        quantity: 0,
        oldQuantity: 1,
      },
    ]);
  });

  test("force resync deletes zero-quantity items", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 0 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 1 },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 2366,
        quantity: 0,
        oldQuantity: 1,
      },
    ]);
  });

  test("force resync lowers quantities", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1, 2366: 2 },
        oldData: [
          { id: 1249, quantity: 1 },
          { id: 2366, quantity: 5 },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 2366,
        quantity: 2,
        oldQuantity: 5,
      },
    ]);
  });

  test("force resync ignores items absent on both sides", () => {
    expect(
      getItemUpdates({
        newData: { 1249: 1 },
        oldData: [{ id: 1249, quantity: 1 }],
        forceResync: true,
      }),
    ).toEqual([]);
  });
});

describe("QUESTS", () => {
  describe("renamed quest (Daddy's Home 21 -> 17229)", () => {
    test("already completed under the old id is not a new completion", () => {
      expect(
        getQuestUpdates({
          newData: { 17229: 2 },
          oldData: [{ id: 21, state: 2 }],
        }),
      ).toEqual([]);
    });

    test("progress under the old id carries over", () => {
      expect(
        getQuestUpdates({
          newData: { 17229: 2 },
          oldData: [{ id: 21, state: 1 }],
        }),
      ).toEqual([{ id: 17229, state: 2, oldState: 1 }]);
    });

    test("an outdated plugin sending the old id is stored under the new id", () => {
      expect(
        getQuestUpdates({
          newData: { 21: 2 },
          oldData: [{ id: 21, state: 1 }],
        }),
      ).toEqual([{ id: 17229, state: 2, oldState: 1 }]);
    });

    test("a state we don't know changes nothing", () => {
      expect(
        getQuestUpdates({
          newData: { 6: 3 },
          oldData: [{ id: 6, state: 2 }],
          forceResync: true,
        }),
      ).toEqual([]);
    });

    test("an outdated plugin is a no-op once migrated", () => {
      expect(
        getQuestUpdates({
          newData: { 21: 2 },
          oldData: [{ id: 17229, state: 2 }],
        }),
      ).toEqual([]);
    });

    test("the new id wins when both are sent", () => {
      expect(
        getQuestUpdates({
          newData: { 21: 0, 17229: 2 },
          oldData: [{ id: 17229, state: 1 }],
        }),
      ).toEqual([{ id: 17229, state: 2, oldState: 1 }]);
    });
  });

  test("no changes", () => {
    expect(
      getQuestUpdates({
        newData: { 0: 1 },
        oldData: [
          {
            id: 0,
            state: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("no progress", () => {
    expect(getQuestUpdates({ newData: { 0: 0 }, oldData: [] })).toEqual([]);
  });

  test("progress", () => {
    expect(
      getQuestUpdates({
        newData: {
          0: 1,
          1: 2,
        },
        oldData: [
          {
            id: 0,
            state: 1,
          },
          {
            id: 1,
            state: 1,
          },
        ],
      }),
    ).toEqual([
      {
        id: 1,
        state: 2,
        oldState: 1,
      },
    ]);
  });

  test("new quest", () => {
    expect(
      getQuestUpdates({
        newData: {
          0: 1,
          1: 1,
          3: 1,
        },
        oldData: [
          {
            id: 0,
            state: 1,
          },
          {
            id: 1,
            state: 1,
          },
        ],
      }),
    ).toEqual([
      {
        id: 3,
        state: 1,
        oldState: 0,
      },
    ]);
  });

  test("unknown quest", () => {
    expect(
      getQuestUpdates({
        newData: {
          0: 1,
          1: 1,
          2: 1,
        },
        oldData: [
          {
            id: 0,
            state: 1,
          },
          {
            id: 1,
            state: 1,
          },
          {
            id: 3,
            state: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("missing quest", () => {
    expect(
      getQuestUpdates({
        newData: {
          0: 1,
          1: 1,
        },
        oldData: [
          {
            id: 0,
            state: 1,
          },
          {
            id: 1,
            state: 1,
          },
          {
            id: 3,
            state: 1,
          },
        ],
      }),
    ).toEqual([]);
  });

  test("regress with forceResync", () => {
    expect(
      getQuestUpdates({
        newData: { 0: 1 },
        oldData: [{ id: 0, state: 2 }],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 0,
        state: 1,
        oldState: 2,
      },
    ]);
  });

  test("regress blocked without forceResync", () => {
    expect(
      getQuestUpdates({
        newData: { 0: 1 },
        oldData: [{ id: 0, state: 2 }],
      }),
    ).toEqual([]);
  });

  test("resync to zero corrects corrupt data", () => {
    expect(
      getQuestUpdates({
        newData: { 0: 0 },
        oldData: [{ id: 0, state: 2 }],
        forceResync: true,
      }),
    ).toEqual([
      {
        id: 0,
        state: 0,
        oldState: 2,
      },
    ]);
  });

  test("zero still skipped without forceResync", () => {
    expect(
      getQuestUpdates({
        newData: { 0: 0 },
        oldData: [{ id: 0, state: 2 }],
      }),
    ).toEqual([]);
  });
});

describe("SKILLS", () => {
  test("no changes", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 1, Strength: 1 },
        oldData: [
          { name: "Attack", xp: 1 },
          { name: "Strength", xp: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("no progress", () => {
    expect(getSkillUpdates({ newData: { Attack: 0 }, oldData: [] })).toEqual(
      [],
    );
  });

  test("progress", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 1, Strength: 2, Defence: 1 },
        oldData: [
          { name: "Attack", xp: 1 },
          { name: "Strength", xp: 1 },
          { name: "Defence", xp: 1 },
        ],
      }),
    ).toEqual([
      {
        name: "Strength",
        xp: 2,
        oldXp: 1,
      },
    ]);
  });

  test("regress", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 4, Strength: 2, Defence: 1 },
        oldData: [
          { name: "Attack", xp: 5 },
          { name: "Strength", xp: 1 },
          { name: "Defence", xp: 1 },
        ],
      }),
    ).toEqual([
      {
        name: "Strength",
        xp: 2,
        oldXp: 1,
      },
    ]);
  });

  test("regress with forceResync", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 4, Strength: 2, Defence: 1 },
        oldData: [
          { name: "Attack", xp: 5 },
          { name: "Strength", xp: 1 },
          { name: "Defence", xp: 1 },
        ],
        forceResync: true,
      }),
    ).toEqual([
      {
        name: "Attack",
        xp: 4,
        oldXp: 5,
      },
      {
        name: "Strength",
        xp: 2,
        oldXp: 1,
      },
    ]);
  });

  test("forceResync skips unchanged skills", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 5, Strength: 1 },
        oldData: [
          { name: "Attack", xp: 5 },
          { name: "Strength", xp: 1 },
        ],
        forceResync: true,
      }),
    ).toEqual([]);
  });

  test("resync to zero corrects corrupt data", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 0 },
        oldData: [{ name: "Attack", xp: 500 }],
        forceResync: true,
      }),
    ).toEqual([
      {
        name: "Attack",
        xp: 0,
        oldXp: 500,
      },
    ]);
  });

  test("zero still skipped without forceResync", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 0 },
        oldData: [{ name: "Attack", xp: 500 }],
      }),
    ).toEqual([]);
  });

  test("new skill", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 1, Strength: 1, Defence: 1 },
        oldData: [
          { name: "Attack", xp: 1 },
          { name: "Strength", xp: 1 },
        ],
      }),
    ).toEqual([
      {
        name: "Defence",
        xp: 1,
        oldXp: 0,
      },
    ]);
  });

  test("unknown skill", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 1, Strength: 1 },
        oldData: [
          { name: "Attack", xp: 1 },
          { name: "Strength", xp: 1 },
          { name: "TestSkill", xp: 1 },
        ],
      }),
    ).toEqual([]);
  });

  test("missing skill", () => {
    expect(
      getSkillUpdates({
        newData: { Attack: 1, Strength: 1 },
        oldData: [
          { name: "Attack", xp: 1 },
          { name: "Strength", xp: 1 },
          { name: "Defence", xp: 1 },
        ],
      }),
    ).toEqual([]);
  });
});

describe("ITEM DELTAS", () => {
  test("no deltas", () => {
    expect(getItemDeltaUpdates({ newDeltas: undefined, items: {} })).toEqual(
      [],
    );
  });

  test("records an increase", () => {
    expect(
      getItemDeltaUpdates({ newDeltas: { 1249: 1, 2366: 3 }, items: {} }),
    ).toEqual([
      { id: 1249, delta: 1, cap: DEFAULT_COLLECTION_LOG_QUANTITY_CAP },
      { id: 2366, delta: 3, cap: DEFAULT_COLLECTION_LOG_QUANTITY_CAP },
    ]);
  });

  test("uncapped items go up to the storage maximum", () => {
    const id = UNCAPPED_COLLECTION_LOG_ITEM_IDS[0]!;
    expect(getItemDeltaUpdates({ newDeltas: { [id]: 5 }, items: {} })).toEqual([
      { id, delta: 5, cap: MAX_COLLECTION_LOG_QUANTITY },
    ]);
  });

  test("skips items the log counts once", () => {
    const id = COUNT_ONCE_COLLECTION_LOG_ITEM_IDS[0]!;
    expect(getItemDeltaUpdates({ newDeltas: { [id]: 1 }, items: {} })).toEqual(
      [],
    );
  });

  test("collection log payload wins over a delta", () => {
    expect(
      getItemDeltaUpdates({ newDeltas: { 1249: 2 }, items: { 1249: 5 } }),
    ).toEqual([]);
  });

  test("ignores items outside the collection log", () => {
    expect(getItemDeltaUpdates({ newDeltas: { 0: 1 }, items: {} })).toEqual([]);
  });

  test("ignores non-positive deltas", () => {
    expect(
      getItemDeltaUpdates({ newDeltas: { 1249: 0, 2366: -3 }, items: {} }),
    ).toEqual([]);
  });

  test("clamps oversized deltas", () => {
    expect(
      getItemDeltaUpdates({ newDeltas: { 1249: 999_999 }, items: {} }),
    ).toEqual([
      {
        id: 1249,
        delta: MAX_ITEM_DELTA,
        cap: DEFAULT_COLLECTION_LOG_QUANTITY_CAP,
      },
    ]);
  });

  test("ignored during a force resync", () => {
    expect(
      getItemDeltaUpdates({
        newDeltas: { 1249: 1 },
        items: {},
        forceResync: true,
      }),
    ).toEqual([]);
  });
});

describe("GIM GROUP SIZE", () => {
  test("keeps the stored size when the plugin didn't report one", () => {
    expect(normalizeGimGroupSize(4, undefined)).toBeUndefined();
  });

  test("stores the reported size for Group Ironmen", () => {
    expect(normalizeGimGroupSize(4, 3)).toBe(3);
    expect(normalizeGimGroupSize(5, 5)).toBe(5);
    expect(normalizeGimGroupSize(6, 2)).toBe(2);
  });

  test("stores 0 for Group Ironmen without a group", () => {
    expect(normalizeGimGroupSize(4, 0)).toBe(0);
  });

  test("stores null for other account types", () => {
    expect(normalizeGimGroupSize(0, 0)).toBeNull();
    expect(normalizeGimGroupSize(1, 3)).toBeNull();
  });

  test("ignores values that can't be a group size", () => {
    expect(normalizeGimGroupSize(4, -1)).toBeUndefined();
    expect(normalizeGimGroupSize(4, 40000)).toBeUndefined();
  });
});
