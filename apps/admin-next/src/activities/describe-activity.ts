import { Result, Schema } from "effect";

import { Activity } from "@runeprofile/domain/activity";
import {
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";
import { withCommas } from "@runeprofile/ui/numbers";
import {
  caTierIcon,
  hiscoreIcon,
  miscIcon,
  skillIcon,
} from "@runeprofile/ui/sprites";

import diaryIcon from "../../../site/src/assets/icons/achievement-diaries.png";
import questIcon from "../../../site/src/assets/icons/quest.png";
import { itemName } from "../items/item-name.ts";
import type { SavedActivity } from "./activities-api.ts";

interface Description {
  readonly title: string;
  /** Only what it is about, for next to others. */
  readonly short: string;
  readonly itemId?: number;
  readonly icon?: string | undefined;
}

const UNKNOWN = "something we don't know";

const skill = (name: string) => skillIcon(name.toLowerCase());
const tier = (tierId: number) =>
  getCombatAchievementTierName(tierId) ?? UNKNOWN;

const describe = Activity.match({
  level_up: ({ data }) => ({
    title: `Reached level ${data.level} in ${data.name}`,
    short: `${data.name} ${data.level}`,
    icon: skill(data.name),
  }),
  new_item_obtained: ({ data }) => ({
    title: `Got ${itemName(data.itemId)}`,
    short: itemName(data.itemId),
    itemId: data.itemId,
  }),
  achievement_diary_tier_completed: ({ data }) => {
    const diary = `${getAchievementDiaryTierName(data.tier) ?? UNKNOWN} diary of ${getAchievementDiaryAreaName(data.areaId) ?? UNKNOWN}`;
    return { title: `Finished the ${diary}`, short: diary, icon: diaryIcon };
  },
  combat_achievement_tier_completed: ({ data }) => ({
    title: `Finished every ${tier(data.tierId)} combat task`,
    short: `Every ${tier(data.tierId)} combat task`,
    icon: caTierIcon(`${data.tierId}`),
  }),
  combat_achievement_tier_reached: ({ data }) => ({
    title: `Reached the ${tier(data.tierId)} combat tier`,
    short: `${tier(data.tierId)} combat tier`,
    icon: caTierIcon(`${data.tierId}`),
  }),
  combat_achievement_task_completed: ({ data }) => {
    const task = getCombatAchievementTaskByIndex(data.taskIndex);
    return {
      title: `Finished the combat task ${task === undefined ? UNKNOWN : `${task.name} (${tier(task.tierId)})`}`,
      short: task?.name ?? UNKNOWN,
      icon: caTierIcon(`${task?.tierId}`),
    };
  },
  quest_completed: ({ data }) => {
    const quest = getQuestById(data.questId)?.name ?? UNKNOWN;
    return { title: `Finished ${quest}`, short: quest, icon: questIcon };
  },
  maxed: () => ({
    title: "Maxed",
    short: "Maxed",
    icon: miscIcon("max_cape"),
  }),
  xp_milestone: ({ data }) => ({
    title: `Reached ${withCommas(data.xp)} XP in ${data.name}`,
    short: `${withCommas(data.xp)} XP in ${data.name}`,
    icon: skill(data.name),
  }),
  valuable_drop: ({ data }) => ({
    title: `Got a drop of ${withCommas(data.value)} gp: ${itemName(data.itemId)}`,
    short: itemName(data.itemId),
    itemId: data.itemId,
  }),
  pet_obtained: ({ data }) => ({
    title: `Got the pet ${itemName(data.itemId)}${data.count > 1 ? `, number ${data.count}` : ""}`,
    short: itemName(data.itemId),
    itemId: data.itemId,
  }),
  kc_milestone: ({ data }) => ({
    title: `Reached ${withCommas(data.kc)} KC at ${getKcBossName(data.boss)}`,
    short: `${withCommas(data.kc)} KC at ${getKcBossName(data.boss)}`,
    icon: hiscoreIcon(data.boss),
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
    onFailure: () => ({
      title: `Unreadable: ${JSON.stringify(data)}`,
      short: "something unreadable",
    }),
  });

const LABELS: Readonly<Record<string, string>> = {
  level_up: "Level",
  new_item_obtained: "Collection log",
  achievement_diary_tier_completed: "Diary",
  combat_achievement_tier_completed: "Combat tier, old way",
  combat_achievement_tier_reached: "Combat tier",
  combat_achievement_task_completed: "Combat task",
  quest_completed: "Quest",
  maxed: "Maxed",
  xp_milestone: "XP",
  valuable_drop: "Drop",
  pet_obtained: "Pet",
  kc_milestone: "Kill count",
};

/** A type that we don't know keeps its own name. */
export const typeLabel = (type: string): string => LABELS[type] ?? type;
