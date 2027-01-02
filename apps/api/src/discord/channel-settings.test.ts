import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";

import type { Activity } from "@runeprofile/domain/activity";
import {
  CA_TASK_DEFAULT_TIER_THRESHOLD,
  type ChannelActivityFilters,
  DEFAULT_CHANNEL_SETTINGS,
  type DiscordChannelSettings,
} from "@runeprofile/runescape/activity-filters";

import {
  addTypeToList,
  filterActivities,
  parseSettings,
  removeFilter,
  setThreshold,
} from "./channel-settings.ts";

const levelUp = (level: number): Activity => ({
  type: "level_up",
  data: { name: "Attack", level },
});
const drop = (value: number): Activity => ({
  type: "valuable_drop",
  data: { itemId: 1, value },
});
const maxed: Activity = { type: "maxed", data: {} };
const quest = (questId: number): Activity => ({
  type: "quest_completed",
  data: { questId },
});
const NOVICE_QUEST = quest(17);
const GRANDMASTER_QUEST = quest(32);
const task = (taskIndex: number): Activity => ({
  type: "combat_achievement_task_completed",
  data: { taskIndex },
});
const EASY_TASK = task(0);
const MASTER_TASK = task(11);
const GRANDMASTER_TASK = task(15);

const filtersOf = (
  filters: Partial<ChannelActivityFilters> = {},
): ChannelActivityFilters => ({
  mode: "blocklist",
  types: [],
  thresholds: {},
  ...filters,
});
const settingsWith = (
  filters: Partial<ChannelActivityFilters> = {},
): DiscordChannelSettings => ({
  version: 2,
  filters: filtersOf(filters),
  format: "cards",
});

describe("a channel gets", () => {
  const gets = (
    activities: ReadonlyArray<Activity>,
    filters: Partial<ChannelActivityFilters>,
    expected: ReadonlyArray<Activity>,
  ) =>
    assert.deepStrictEqual(
      filterActivities(activities, filtersOf(filters)),
      expected,
    );

  it("everything without filters", () => {
    const all = [levelUp(40), drop(500_000), maxed];
    gets(all, {}, all);
  });

  it("only what it allows", () => {
    gets(
      [levelUp(40), drop(500_000), maxed],
      { mode: "allowlist", types: ["maxed"] },
      [maxed],
    );
  });

  it("nothing that it blocks", () => {
    gets([levelUp(40), maxed], { types: ["maxed"] }, [levelUp(40)]);
  });

  it("what reaches the threshold of its type", () => {
    gets(
      [levelUp(40), levelUp(50), drop(1), maxed],
      { thresholds: { level_up: 50 } },
      [levelUp(50), drop(1), maxed],
    );
    gets(
      [levelUp(40), levelUp(60), maxed],
      { mode: "allowlist", types: ["level_up"], thresholds: { level_up: 50 } },
      [levelUp(60)],
    );
  });

  it("quests and combat achievements by how hard they are", () => {
    gets(
      [NOVICE_QUEST, GRANDMASTER_QUEST],
      { thresholds: { quest_completed: 2 } },
      [GRANDMASTER_QUEST],
    );
    gets(
      [EASY_TASK, MASTER_TASK, GRANDMASTER_TASK],
      { thresholds: { combat_achievement_task_completed: 6 } },
      [GRANDMASTER_TASK],
    );
  });

  it("by default only what is worth telling", () => {
    const worth = [
      levelUp(50),
      drop(1_500_000),
      GRANDMASTER_QUEST,
      MASTER_TASK,
      GRANDMASTER_TASK,
    ];
    gets(
      [levelUp(40), NOVICE_QUEST, EASY_TASK, ...worth],
      DEFAULT_CHANNEL_SETTINGS.filters,
      worth,
    );
  });

  describe("a first pet", () => {
    const BEAVER = 13322;
    const pet: Activity = {
      type: "pet_obtained",
      data: { itemId: BEAVER, count: 1 },
    };
    const item = (itemId: number): Activity => ({
      type: "new_item_obtained",
      data: { itemId },
    });

    it("once", () => {
      gets([item(BEAVER), item(1), pet], {}, [item(1), pet]);
    });

    it("as an item when it blocks pets", () => {
      gets([item(BEAVER), pet], { types: ["pet_obtained"] }, [item(BEAVER)]);
    });

    it("as a pet when it only allows those", () => {
      gets(
        [item(BEAVER), item(1), pet],
        { mode: "allowlist", types: ["pet_obtained"] },
        [pet],
      );
    });
  });
});

describe("listing a type", () => {
  it("happens once", () => {
    const { settings } = addTypeToList(settingsWith(), "maxed", "blocklist");
    assert.deepStrictEqual(settings, settingsWith({ types: ["maxed"] }));
    assert.deepStrictEqual(addTypeToList(settings, "maxed", "blocklist"), {
      settings,
    });
  });

  it("the other way starts a new list, and says so", () => {
    const thresholds = { level_up: 50 };
    const blocked = settingsWith({ types: ["maxed", "level_up"], thresholds });
    const { settings, notice } = addTypeToList(
      blocked,
      "valuable_drop",
      "allowlist",
    );
    assert.deepStrictEqual(
      settings,
      settingsWith({ mode: "allowlist", types: ["valuable_drop"], thresholds }),
    );
    assert.strictEqual(
      notice,
      "This channel now uses an allow list — removed 2 block filters.",
    );
  });

  it("the other way says nothing when the list was empty", () => {
    const { settings, notice } = addTypeToList(
      settingsWith(),
      "maxed",
      "allowlist",
    );
    assert.strictEqual(settings.filters.mode, "allowlist");
    assert.isUndefined(notice);
  });
});

it("a threshold replaces the one before it", () => {
  const settings = setThreshold(settingsWith(), "level_up", 50);
  assert.deepStrictEqual(
    setThreshold(settings, "level_up", 70),
    settingsWith({ thresholds: { level_up: 70 } }),
  );
});

describe("removing a filter", () => {
  const types = ["level_up", "maxed"] as const;
  const thresholds = { level_up: 50 };
  const both = settingsWith({
    mode: "allowlist",
    types: [...types],
    thresholds,
  });

  it("removes the type, the threshold or both", () => {
    assert.deepStrictEqual(removeFilter(both, "level_up", "all"), {
      settings: settingsWith({ mode: "allowlist", types: ["maxed"] }),
    });
    assert.deepStrictEqual(removeFilter(both, "level_up", "threshold"), {
      settings: settingsWith({ mode: "allowlist", types: [...types] }),
    });
    assert.deepStrictEqual(removeFilter(both, "level_up", "list"), {
      settings: settingsWith({
        mode: "allowlist",
        types: ["maxed"],
        thresholds,
      }),
    });
  });

  it("of the last type that is allowed allows everything again", () => {
    const one = settingsWith({ mode: "allowlist", types: ["maxed"] });
    const change = removeFilter(one, "maxed", "all");
    assert.deepStrictEqual(change?.settings, settingsWith());
    assert.include(change?.notice, "receives every type again");
  });

  it("that isn't there changes nothing", () => {
    assert.isNull(removeFilter(settingsWith(), "maxed", "all"));
    assert.isNull(removeFilter(both, "maxed", "threshold"));
  });
});

describe("saved settings", () => {
  it.effect("are read as they are", () =>
    Effect.gen(function* () {
      const settings = settingsWith({ thresholds: { level_up: 70 } });
      assert.deepStrictEqual(yield* parseSettings(settings), settings);
    }),
  );

  it.effect("of the first version get a threshold it didn't have", () =>
    Effect.gen(function* () {
      const filters = filtersOf({
        types: ["maxed"],
        thresholds: { level_up: 70 },
      });
      assert.deepStrictEqual(
        yield* parseSettings({ version: 1, filters }),
        settingsWith({
          ...filters,
          thresholds: {
            level_up: 70,
            combat_achievement_task_completed: CA_TASK_DEFAULT_TIER_THRESHOLD,
          },
        }),
      );
    }),
  );

  for (const stored of [{ version: 99 }, null, "nonsense"]) {
    it.effect(`count as none when they are ${JSON.stringify(stored)}`, () =>
      Effect.gen(function* () {
        assert.strictEqual(
          yield* parseSettings(stored),
          DEFAULT_CHANNEL_SETTINGS,
        );
      }),
    );
  }
});
