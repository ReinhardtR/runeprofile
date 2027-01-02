import type { Array } from "effect";

import type { Activity } from "@runeprofile/domain/activity";

/** One of each type. */
export const PRESETS: Array.NonEmptyReadonlyArray<{
  readonly label: string;
  readonly activity: Activity;
}> = [
  {
    label: "Level up, 99 Slayer",
    activity: { type: "level_up", data: { name: "Slayer", level: 99 } },
  },
  {
    label: "XP milestone, 50M Slayer",
    activity: {
      type: "xp_milestone",
      data: { name: "Slayer", xp: 50_000_000 },
    },
  },
  {
    label: "Kill count, 1,000 Zulrah",
    activity: { type: "kc_milestone", data: { boss: "Zulrah", kc: 1000 } },
  },
  {
    label: "Collection log, Twisted bow",
    activity: { type: "new_item_obtained", data: { itemId: 20997 } },
  },
  {
    label: "Valuable drop, Twisted bow",
    activity: {
      type: "valuable_drop",
      data: { itemId: 20997, value: 1_450_000_000 },
    },
  },
  {
    label: "Pet, first Beaver",
    activity: { type: "pet_obtained", data: { itemId: 13322, count: 1 } },
  },
  {
    label: "Pet, second Beaver",
    activity: { type: "pet_obtained", data: { itemId: 13322, count: 2 } },
  },
  {
    label: "Quest, Desert Treasure II",
    activity: { type: "quest_completed", data: { questId: 2343 } },
  },
  {
    label: "Diary, elite Desert",
    activity: {
      type: "achievement_diary_tier_completed",
      data: { areaId: 5, tier: 3 },
    },
  },
  {
    label: "Combat tier completed, Grandmaster",
    activity: {
      type: "combat_achievement_tier_completed",
      data: { tierId: 6 },
    },
  },
  {
    label: "Combat tier reached, Master",
    activity: { type: "combat_achievement_tier_reached", data: { tierId: 5 } },
  },
  {
    label: "Combat task, The Worst Ranged Weapon",
    activity: {
      type: "combat_achievement_task_completed",
      data: { taskIndex: 14 },
    },
  },
  { label: "Maxed", activity: { type: "maxed", data: {} } },
];
