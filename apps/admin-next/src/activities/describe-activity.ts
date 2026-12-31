import { Result, Schema } from "effect";

import { Activity } from "@runeprofile/domain/activity";
import {
  COLLECTION_LOG_ITEMS,
  getAchievementDiaryById,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getQuestById,
} from "@runeprofile/runescape";

import type { SavedActivity } from "./activities-api.ts";

interface Description {
  readonly title: string;
  readonly detail?: string;
  readonly itemId?: number;
}

const amount = new Intl.NumberFormat("en-US");

const item = (itemId: number, suffix = ""): Description => ({
  title: `${COLLECTION_LOG_ITEMS[itemId] ?? "Unknown item"}${suffix}`,
  detail: `Item ${itemId}`,
  itemId,
});

const tierOf = (tierId: number) =>
  getCombatAchievementTierName(tierId) ?? "Unknown tier";

const describe = Activity.match({
  level_up: ({ data }) => ({ title: `${data.name} → Level ${data.level}` }),
  new_item_obtained: ({ data }) => item(data.itemId),
  achievement_diary_tier_completed: ({ data }) => ({
    title: `${getAchievementDiaryById(data.areaId)?.name ?? "Unknown diary"}, tier ${data.tier}`,
    detail: `Area ${data.areaId}`,
  }),
  combat_achievement_tier_completed: ({ data }) => ({
    title: tierOf(data.tierId),
    detail: `Tier ${data.tierId}`,
  }),
  combat_achievement_tier_reached: ({ data }) => ({
    title: tierOf(data.tierId),
    detail: `Tier ${data.tierId}`,
  }),
  combat_achievement_task_completed: ({ data }) => {
    const task = getCombatAchievementTaskByIndex(data.taskIndex);
    return {
      title:
        task === undefined
          ? "Unknown task"
          : `${task.name}, ${tierOf(task.tierId)}`,
      detail: `Task ${data.taskIndex}`,
    };
  },
  quest_completed: ({ data }) => ({
    title: getQuestById(data.questId)?.name ?? "Unknown quest",
    detail: `Quest ${data.questId}`,
  }),
  maxed: () => ({ title: "Maxed" }),
  xp_milestone: ({ data }) => ({
    title: `${data.name} → ${amount.format(data.xp)} XP`,
  }),
  valuable_drop: ({ data }) =>
    item(data.itemId, `, ${amount.format(data.value)} gp`),
  pet_obtained: ({ data }) => item(data.itemId, ` ×${data.count}`),
  kc_milestone: ({ data }) => ({
    title: `${data.boss} → ${amount.format(data.kc)} KC`,
  }),
}) satisfies (activity: Activity) => Description;

const read = Schema.decodeUnknownResult(Activity);

/** An activity that doesn't fit its own type shows as it's stored. */
export const describeActivity = ({
  data,
  type,
}: Pick<SavedActivity, "data" | "type">): Description =>
  Result.match(read({ type, data }), {
    onSuccess: describe,
    onFailure: () => ({ title: "Unreadable", detail: JSON.stringify(data) }),
  });

export const typeLabel = (type: string): string => {
  const words = type.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
