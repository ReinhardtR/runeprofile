import { assert, describe, it } from "@effect/vitest";
import { Array } from "effect";

import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";
import {
  COUNT_ONCE_COLLECTION_LOG_ITEM_IDS,
  DEFAULT_COLLECTION_LOG_QUANTITY_CAP,
  MAX_COLLECTION_LOG_QUANTITY,
  UNCAPPED_COLLECTION_LOG_ITEM_IDS,
} from "@runeprofile/runescape/collection-log-quantity-caps";

import {
  type Change,
  MAX_ADDED,
  NO_PROGRESS,
  type Numbers,
  type Progress,
  type ProgressReport,
  changesByLoot,
  changesIn,
  groupSizeOf,
  isLoading,
  itemDiscrepancies,
  itemGoals,
  withChanges,
} from "./progress.ts";

const NOTHING: ProgressReport = {
  achievementDiaryTiers: [],
  combatAchievementVarps: {},
  items: {},
  quests: {},
  skills: {},
};

const changes = (
  saved: Partial<Progress>,
  report: Partial<ProgressReport>,
  resync = { profile: false, items: false },
) => changesIn({ ...NO_PROGRESS, ...saved }, { ...NOTHING, ...report }, resync);

const RESYNC = { profile: true, items: true };

/** What the four lists of numbers have in common. */
const lists = {
  "diary tiers": {
    // The first two tiers of the second area, and one that doesn't exist.
    ids: [10, 11, 13, 1009],
    run: (saved: Numbers, reported: Numbers, resync = RESYNC) => {
      const tiers = (numbers: Numbers) =>
        Object.entries(numbers).map(([id, completedCount]) => ({
          areaId: Math.floor(Number(id) / 10),
          tierIndex: Number(id) % 10,
          completedCount,
        }));
      return changes(
        { achievementDiaryTiers: tiers(saved) },
        { achievementDiaryTiers: tiers(reported) },
        resync,
      ).diaryTiers;
    },
  },
  "combat tiers": {
    ids: [1, 2, 3, 0],
    run: (saved: Numbers, reported: Numbers, resync = RESYNC) =>
      changes(
        {
          combatAchievementTiers: Object.entries(saved).map(
            ([id, completedCount]) => ({ id: Number(id), completedCount }),
          ),
        },
        { combatAchievementTiers: reported },
        resync,
      ).combatTiers,
  },
  quests: {
    ids: [0, 1, 3, 2],
    run: (saved: Numbers, reported: Numbers, resync = RESYNC) =>
      changes(
        {
          quests: Object.entries(saved).map(([id, state]) => ({
            id: Number(id),
            state,
          })),
        },
        { quests: reported },
        resync,
      ).quests,
  },
  skills: {
    ids: ["Attack", "Strength", "Defence", "Dancing"],
    run: (saved: Numbers, reported: Numbers, resync = RESYNC) =>
      changes(
        {
          skills: Object.entries(saved).map(([name, xp]) => ({ name, xp })),
        },
        { skills: reported },
        resync,
      ).skills,
  },
  items: {
    ids: [1249, 2366, 2577, 0],
    run: (saved: Numbers, reported: Numbers, resync = RESYNC) =>
      changes(
        {
          items: Object.entries(saved).map(([id, quantity]) => ({
            id: Number(id),
            quantity,
          })),
        },
        { items: reported },
        resync,
      ).items,
  },
} satisfies Record<
  string,
  {
    ids: ReadonlyArray<number | string>;
    run: (
      saved: Numbers,
      reported: Numbers,
      resync?: typeof RESYNC,
    ) => ReadonlyArray<Change<number | string>>;
  }
>;

const AUTOSYNC = { profile: false, items: false };

describe.each(Object.entries(lists))("%s", (kind, { ids, run }) => {
  const [a = "", b = "", c = "", unknown = ""] = ids;

  it("that are the same change nothing", () => {
    assert.deepStrictEqual(run({ [a]: 1 }, { [a]: 1 }, AUTOSYNC), []);
    assert.deepStrictEqual(run({ [a]: 1 }, { [a]: 1 }), []);
  });

  it("that are zero say nothing", () => {
    assert.deepStrictEqual(run({}, { [a]: 0 }, AUTOSYNC), []);
    assert.deepStrictEqual(run({}, { [a]: 0 }), []);
    assert.deepStrictEqual(run({ [a]: 2 }, { [a]: 0 }, AUTOSYNC), []);
  });

  it("go up", () => {
    assert.deepStrictEqual(
      run({ [a]: 1, [b]: 1 }, { [a]: 1, [b]: 2, [c]: 1 }, AUTOSYNC),
      [
        { id: b, from: 1, to: 2 },
        { id: c, from: 0, to: 1 },
      ] as ReadonlyArray<Change<string | number>>,
    );
  });

  it("only go down with a resync", () => {
    assert.deepStrictEqual(run({ [a]: 2 }, { [a]: 1 }, AUTOSYNC), []);
    assert.deepStrictEqual(run({ [a]: 2 }, { [a]: 1 }), [
      { id: a, from: 2, to: 1 },
    ] as ReadonlyArray<Change<string | number>>);
    assert.deepStrictEqual(run({ [a]: 2 }, { [a]: 0 }), [
      { id: a, from: 2, to: 0 },
    ] as ReadonlyArray<Change<string | number>>);
  });

  it("that the game doesn't have are left out", () => {
    assert.deepStrictEqual(run({}, { [unknown]: 1 }, AUTOSYNC), []);
  });

  it("that aren't reported stay, except items that a resync takes off", () => {
    assert.deepStrictEqual(run({ [a]: 1, [b]: 1 }, { [a]: 1 }, AUTOSYNC), []);
    assert.deepStrictEqual(
      run({ [a]: 1, [b]: 1 }, { [a]: 1 }),
      (kind === "items" ? [{ id: b, from: 1, to: 0 }] : []) as ReadonlyArray<
        Change<string | number>
      >,
    );
  });
});

describe("a skill without any XP", () => {
  const Agility = { id: "Agility", from: 0, to: 0 };

  it("is remembered, once", () => {
    const report = { skills: { Attack: 5, Agility: 0 } };
    assert.deepStrictEqual(
      changes({ skills: [{ name: "Attack", xp: 5 }] }, report, AUTOSYNC).skills,
      [Agility],
    );
    const { skills } = changes({}, report, AUTOSYNC);
    assert.deepStrictEqual(skills.slice(1), [Agility]);
    const saved = skills.map(({ id: name, to: xp }) => ({ name, xp }));
    assert.deepStrictEqual(
      changes({ skills: saved }, report, RESYNC).skills,
      [],
    );
  });

  it("says nothing when the game is still loading", () => {
    assert.isTrue(isLoading({ Attack: 0, Agility: 0 }));
    assert.isFalse(isLoading({ Attack: 5, Agility: 0 }));
    // Not every plugin sends them.
    assert.isFalse(isLoading({}));
  });
});

describe("diary tiers", () => {
  it("count once, and only when there is such a tier", () => {
    const tier = (
      areaId: number,
      tierIndex: number,
      completedCount: number,
    ) => ({
      areaId,
      tierIndex,
      completedCount,
    });
    assert.deepStrictEqual(
      changes(
        {},
        {
          achievementDiaryTiers: [tier(1, 0, 4), tier(1, 0, 9), tier(0, 11, 5)],
        },
      ).diaryTiers,
      [{ id: 10, from: 0, to: 4 }],
    );
  });
});

describe("items", () => {
  const wholeLog = Object.fromEntries(
    COLLECTION_LOG_ITEM_IDS.slice(0, 20).map((id) => [id, 1]),
  );
  const [first = 0] = COLLECTION_LOG_ITEM_IDS;

  it("go down with a whole log too", () => {
    const saved = { items: [{ id: first, quantity: 5 }] };
    assert.deepInclude(changes(saved, { items: wholeLog }).items, {
      id: first,
      from: 5,
      to: 1,
    });
  });

  it("we have too many of are found with a whole log", () => {
    const saved = {
      ...NO_PROGRESS,
      items: [
        { id: first, quantity: 5 },
        { id: 1, quantity: 2 },
        { id: COLLECTION_LOG_ITEM_IDS[1] ?? 0, quantity: 1 },
      ],
    };
    assert.isNull(itemDiscrepancies(saved, { [first]: 1 }));
    assert.deepStrictEqual(itemDiscrepancies(saved, wholeLog), {
      items: [
        { itemId: first, realQuantity: 1, storedQuantity: 5 },
        { itemId: 1, realQuantity: 0, storedQuantity: 2 },
      ],
      inputItemCount: 20,
      storedItemCount: 3,
    });
  });
});

describe("quests that got another id", () => {
  const quests = (saved: Numbers, reported: Numbers) =>
    lists.quests.run(saved, reported, AUTOSYNC);

  it("keep the progress they had", () => {
    assert.deepStrictEqual(quests({ 21: 2 }, { 17229: 2 }), []);
    assert.deepStrictEqual(quests({ 21: 1 }, { 17229: 2 }), [
      { id: 17229, from: 1, to: 2 },
    ]);
  });

  it("can come from an old plugin", () => {
    assert.deepStrictEqual(quests({ 21: 1 }, { 21: 2 }), [
      { id: 17229, from: 1, to: 2 },
    ]);
    assert.deepStrictEqual(quests({ 17229: 2 }, { 21: 2 }), []);
    assert.deepStrictEqual(quests({ 17229: 1 }, { 21: 0, 17229: 2 }), [
      { id: 17229, from: 1, to: 2 },
    ]);
  });

  it("don't change to a state we don't know", () => {
    assert.deepStrictEqual(lists.quests.run({ 6: 2 }, { 6: 3 }), []);
  });
});

describe("combat varps", () => {
  const varps = (saved: Numbers | null, reported: Numbers) =>
    changes(
      { combatAchievementVarps: saved },
      { combatAchievementVarps: reported },
    ).combatVarps;

  it("are saved together when one changed", () => {
    assert.isNull(varps({ 1: 5 }, {}));
    assert.isNull(varps({ 1: 5, 2: 6 }, { 2: 6, 1: 5 }));
    assert.deepStrictEqual(varps({ 1: 5 }, { 1: 5, 2: 0 }), { 1: 5, 2: 0 });
    assert.deepStrictEqual(varps(null, { 1: 5 }), { 1: 5 });
  });
});

describe("loot", () => {
  const goals = (
    added: Numbers,
    { owned = {}, items = {} }: { owned?: Numbers; items?: Numbers } = {},
  ) =>
    itemGoals(
      Object.entries(owned).map(([id, quantity]) => ({
        id: Number(id),
        quantity,
      })),
      added,
      items,
    );

  it("adds to items that are in the log", () => {
    const owned = { 1249: 1, 2366: 2 };
    assert.deepStrictEqual(goals({ 1249: 1, 2366: 3, 2577: 1 }, { owned }), [
      { id: 1249, from: 1, to: 2 },
      { id: 2366, from: 2, to: 5 },
    ]);
    assert.deepStrictEqual(goals({ 1249: 1 }, { owned: { 1249: 0 } }), []);
    assert.deepStrictEqual(goals({ 0: 1 }, { owned: { 0: 1 } }), []);
  });

  it("stops where the game stops counting", () => {
    const [uncapped = 0] = UNCAPPED_COLLECTION_LOG_ITEM_IDS;
    const [once = 0] = COUNT_ONCE_COLLECTION_LOG_ITEM_IDS;
    const owned = {
      1249: DEFAULT_COLLECTION_LOG_QUANTITY_CAP - 1,
      2366: DEFAULT_COLLECTION_LOG_QUANTITY_CAP + 50,
      [uncapped]: MAX_COLLECTION_LOG_QUANTITY - 2,
      [once]: 1,
    };
    const added = { 1249: 5, 2366: 5, [uncapped]: 5, [once]: 5 };
    assert.sameDeepMembers(
      [...goals(added, { owned })],
      [
        { id: 1249, from: 249, to: DEFAULT_COLLECTION_LOG_QUANTITY_CAP },
        { id: 2366, from: 300, to: 300 },
        { id: uncapped, from: 65_533, to: MAX_COLLECTION_LOG_QUANTITY },
      ],
    );
  });

  it("that makes no sense is ignored", () => {
    const [uncapped = 0] = UNCAPPED_COLLECTION_LOG_ITEM_IDS;
    const owned = { 1249: 1, 2366: 1, [uncapped]: 1 };
    assert.deepStrictEqual(goals({ 1249: 0, 2366: -3 }, { owned }), []);
    assert.deepStrictEqual(goals({ 1249: 0.5 }, { owned }), []);
    assert.deepStrictEqual(goals({ [uncapped]: 999_999 }, { owned }), [
      { id: uncapped, from: 1, to: 1 + MAX_ADDED },
    ]);
  });

  it("is ignored when the log itself has the item", () => {
    const owned = { 1249: 1 };
    assert.deepStrictEqual(
      goals({ 1249: 2 }, { owned, items: { 1249: 5 } }),
      [],
    );
  });

  it("changes nothing the second time", () => {
    const goal = [{ id: 1249, from: 2, to: 3 }];
    const saved = (quantity: number) => ({
      ...NO_PROGRESS,
      items: [{ id: 1249, quantity }],
    });
    assert.deepStrictEqual(changesByLoot(saved(2), goal), [
      { id: 1249, from: 2, to: 3 },
    ]);
    assert.deepStrictEqual(changesByLoot(saved(3), goal), []);
    assert.deepStrictEqual(changesByLoot(saved(4), goal), []);
    assert.deepStrictEqual(changesByLoot(saved(0), goal), []);
    assert.deepStrictEqual(changesByLoot(NO_PROGRESS, goal), []);
  });

  it("is added to what a whole log took down in the meantime", () => {
    const saved = { ...NO_PROGRESS, items: [{ id: 1249, quantity: 3 }] };
    assert.deepStrictEqual(
      changesByLoot(saved, [{ id: 1249, from: 50, to: 51 }]),
      [{ id: 1249, from: 3, to: 4 }],
    );
  });
});

describe("saving changes", () => {
  it("keeps what didn't change, and forgets items that are gone", () => {
    const saved: Progress = {
      achievementDiaryTiers: [
        { areaId: 1, tierIndex: 0, completedCount: 2 },
        { areaId: 11, tierIndex: 3, completedCount: 1 },
      ],
      combatAchievementTiers: [{ id: 1, completedCount: 3 }],
      combatAchievementVarps: { 1: 5 },
      items: [
        { id: 1249, quantity: 1 },
        { id: 2366, quantity: 1 },
      ],
      quests: [{ id: 1, state: 1 }],
      skills: [{ name: "Attack", xp: 5 }],
    };
    const [change] = Array.make({ from: 0, to: 4 });
    assert.deepStrictEqual(
      withChanges(saved, {
        diaryTiers: [
          { id: 113, ...change },
          { id: 2, ...change },
        ],
        combatTiers: [{ id: 2, ...change }],
        combatVarps: null,
        items: [
          { id: 1249, from: 1, to: 0 },
          { id: 2577, ...change },
        ],
        quests: [{ id: 1, from: 1, to: 2 }],
        skills: [{ id: "Magic", ...change }],
      }),
      {
        achievementDiaryTiers: [
          { areaId: 1, tierIndex: 0, completedCount: 2 },
          { areaId: 11, tierIndex: 3, completedCount: 4 },
          { areaId: 0, tierIndex: 2, completedCount: 4 },
        ],
        combatAchievementTiers: [
          { id: 1, completedCount: 3 },
          { id: 2, completedCount: 4 },
        ],
        combatAchievementVarps: { 1: 5 },
        items: [
          { id: 2366, quantity: 1 },
          { id: 2577, quantity: 4 },
        ],
        quests: [{ id: 1, state: 2 }],
        skills: [
          { name: "Attack", xp: 5 },
          { name: "Magic", xp: 4 },
        ],
      },
    );
  });
});

describe("the size of a group", () => {
  it("is for who can be in one", () => {
    assert.strictEqual(groupSizeOf(4, 3), 3);
    assert.strictEqual(groupSizeOf(5, 5), 5);
    assert.strictEqual(groupSizeOf(6, 0), 0);
    assert.isNull(groupSizeOf(0, 0));
    assert.isNull(groupSizeOf(1, 3));
  });

  it("stays what it was without a size that makes sense", () => {
    assert.isUndefined(groupSizeOf(4, undefined));
    assert.isUndefined(groupSizeOf(0, undefined));
    assert.isUndefined(groupSizeOf(4, -1));
    assert.isUndefined(groupSizeOf(4, 40000));
  });
});
