import {
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";
import { formatAmount, withCommas } from "@runeprofile/ui/numbers";

import { itemName, tierName } from "./activity-picture.ts";
import { Activity } from "./activity.ts";
import { type Phrase, linked, thing } from "./phrases.ts";

/** What a player did, in words. */
export interface Story {
  readonly sentence: ReadonlyArray<Phrase>;
  /** Under its picture. Left out when the picture says it all. */
  readonly label?: string;
  readonly note?: string | undefined;
}

const GRANDMASTER = 6;

/** Nothing for a kind that is too old to show anywhere. */
export const storyOf = Activity.match({
  new_item_obtained: ({ data }): Story => ({
    sentence: ["Obtained", linked(itemName(data.itemId))],
  }),
  level_up: ({ data: { name, level } }): Story => ({
    sentence: ["Reached level", thing(`${level} in ${name}`)],
    label: `Lvl. ${level}`,
  }),
  xp_milestone: ({ data: { name, xp } }): Story => ({
    sentence: [
      "Reached",
      {
        thing: `${formatAmount(xp)} XP in ${name}`,
        isMilestone: xp >= MAX_SKILL_XP,
      },
    ],
    label: formatAmount(xp),
  }),
  kc_milestone: ({ data: { boss, kc } }): Story => ({
    sentence: [
      kc === 1 ? "Got" : "Reached",
      thing(
        `${kc === 1 ? "first" : withCommas(kc)} KC at ${getKcBossName(boss)}`,
      ),
    ],
    label: `${formatAmount(kc)} KC`,
  }),
  achievement_diary_tier_completed: ({ data: { areaId, tier } }): Story => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    const name = getAchievementDiaryTierName(tier) ?? "Unknown";
    return {
      sentence: ["Completed the", thing(`${area} ${name} Diary`)],
      label: name,
    };
  },
  combat_achievement_tier_completed: (): Story | undefined => undefined,
  combat_achievement_tier_reached: ({ data: { tierId } }): Story => ({
    sentence: [
      "Reached the",
      {
        thing: `${tierName(tierId)} Combat Achievement Tier`,
        isMilestone: tierId === GRANDMASTER,
      },
    ],
    label: tierId === GRANDMASTER ? "GM" : tierName(tierId),
  }),
  combat_achievement_task_completed: ({ data: { taskIndex } }): Story => {
    const task = getCombatAchievementTaskByIndex(taskIndex);
    return {
      sentence: ["Completed", thing(task?.name ?? "Unknown Task")],
      label: "Task",
      note: task?.description,
    };
  },
  quest_completed: ({ data: { questId } }): Story => {
    const quest = getQuestById(questId);
    const points = quest?.points ?? 0;
    return {
      sentence: ["Completed", quest ? linked(quest.name) : thing("Unknown")],
      label: `${points} ${points === 1 ? "pt" : "pts"}`,
    };
  },
  maxed: (): Story => ({
    sentence: [{ thing: "Maxed", isMilestone: true }, "all skills."],
    label: "Maxed",
  }),
  pet_obtained: ({ data: { itemId, count } }): Story => ({
    sentence: [
      count > 1 ? "Received a duplicate pet" : "Received a new pet",
      linked(itemName(itemId)),
      ...(count > 1 ? [thing(`(x${count})`)] : []),
    ],
    label: count > 1 ? `Pet x${count}` : "Pet",
  }),
  valuable_drop: ({ data: { value }, itemName }): Story => ({
    sentence: [
      "Received",
      itemName ? linked(itemName) : "a valuable drop",
      "worth",
      thing(`${withCommas(value)}\u00a0gp`),
    ],
    label: formatAmount(value),
  }),
});

/** Its sentence after someone's name. */
export const sentenceAfterName = (
  activity: Activity,
): Story["sentence"] | undefined => {
  const { sentence = [] } = storyOf(activity) ?? {};
  if (activity.type === "maxed") return ["has", ...sentence];
  const [verb, ...rest] = sentence;
  if (typeof verb !== "string") return undefined;
  return [verb === "Got" ? "got their" : verb.toLowerCase(), ...rest];
};
