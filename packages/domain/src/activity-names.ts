import { Record } from "effect";

import {
  ACHIEVEMENT_DIARY_TIER_NAMES,
  getAchievementDiaryById,
} from "@runeprofile/runescape/achievement-diaries";
import {
  COMBAT_ACHIEVEMENT_TIERS,
  getCombatAchievementTaskByIndex,
} from "@runeprofile/runescape/combat-achievements";
import { getQuestById } from "@runeprofile/runescape/quests";

import { Activity } from "./activity.ts";
import { droppedItemNameOf, itemNameField, itemNameOf } from "./item-names.ts";

const combatTierNameOf = (tierId: number) =>
  COMBAT_ACHIEVEMENT_TIERS.find((tier) => tier.id === tierId)?.name;

const known = (names: Record<string, string | undefined>) =>
  Record.filter(names, (name) => name !== undefined);

const noNames = () => ({});

/** The names behind the ids in an activity, as far as we know them. */
export const namesInActivity: (activity: Activity) => Record<string, string> =
  Activity.match({
    new_item_obtained: ({ data }) =>
      known({ itemName: itemNameOf(data.itemId) }),
    pet_obtained: ({ data }) => known({ itemName: itemNameOf(data.itemId) }),
    valuable_drop: ({ data }) =>
      known({ itemName: droppedItemNameOf(data.itemId) }),
    quest_completed: ({ data }) =>
      known({ questName: getQuestById(data.questId)?.name }),
    achievement_diary_tier_completed: ({ data }) =>
      known({
        areaName: getAchievementDiaryById(data.areaId)?.name,
        tierName: ACHIEVEMENT_DIARY_TIER_NAMES[data.tier] ?? "Unknown",
      }),
    combat_achievement_tier_completed: ({ data }) =>
      known({ tierName: combatTierNameOf(data.tierId) }),
    combat_achievement_tier_reached: ({ data }) =>
      known({ tierName: combatTierNameOf(data.tierId) }),
    combat_achievement_task_completed: ({ data }) => {
      const task = getCombatAchievementTaskByIndex(data.taskIndex);
      return task
        ? {
            taskName: task.name,
            tierName: combatTierNameOf(task.tierId) ?? "Unknown",
          }
        : {};
    },
    level_up: noNames,
    xp_milestone: noNames,
    kc_milestone: noNames,
    maxed: noNames,
  });

/** With the name of what dropped. The website knows all other names itself. */
export const withDropName = (
  activity: Activity,
): Activity & { readonly itemName?: string } =>
  activity.type === "valuable_drop"
    ? {
        ...activity,
        ...itemNameField(droppedItemNameOf(activity.data.itemId)),
      }
    : activity;
