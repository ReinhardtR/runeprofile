import {
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";

import { formatAmount, withCommas } from "../format/numbers.ts";
import { itemName, tierName } from "./activity-picture.ts";
import { Activity } from "./activity.ts";
import { type Phrase, thing } from "./phrases.ts";

/** An activity in a few words, for next to its picture. */
export interface Story {
  /** Under the picture. Left out when the picture says it all. */
  readonly label?: string;
  readonly sentence: ReadonlyArray<Phrase>;
  readonly note?: string | undefined;
  readonly wikiPage?: string | undefined;
  readonly isMilestone?: boolean;
}

const GRANDMASTER = 6;

/** Nothing for a kind that is too old to show anywhere. */
export const storyOf = Activity.match({
  new_item_obtained: ({ data }): Story => ({
    sentence: [itemName(data.itemId)],
    wikiPage: itemName(data.itemId),
  }),
  level_up: ({ data: { name, level } }): Story => ({
    label: `Lvl. ${level}`,
    sentence: ["Reached level ", thing(`${level}`), " in ", thing(name)],
  }),
  xp_milestone: ({ data: { name, xp } }): Story => ({
    label: formatAmount(xp),
    sentence: ["Reached ", thing(formatAmount(xp)), " XP in ", thing(name)],
    isMilestone: xp >= MAX_SKILL_XP,
  }),
  kc_milestone: ({ data: { boss, kc } }): Story => ({
    label: `${formatAmount(kc)} KC`,
    sentence: [
      kc === 1 ? "Got " : "Reached ",
      thing(kc === 1 ? "first" : withCommas(kc)),
      " KC at ",
      thing(getKcBossName(boss)),
    ],
  }),
  achievement_diary_tier_completed: ({ data: { areaId, tier } }): Story => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    const name = getAchievementDiaryTierName(tier) ?? "Unknown";
    return {
      label: name,
      sentence: ["Completed the ", thing(`${area} ${name}`), " Diary"],
    };
  },
  combat_achievement_tier_completed: (): Story | undefined => undefined,
  combat_achievement_tier_reached: ({ data: { tierId } }): Story => ({
    label: tierId === GRANDMASTER ? "GM" : tierName(tierId),
    sentence: [
      "Reached the ",
      thing(tierName(tierId)),
      " Combat Achievement Tier",
    ],
    isMilestone: tierId === GRANDMASTER,
  }),
  combat_achievement_task_completed: ({ data: { taskIndex } }): Story => {
    const task = getCombatAchievementTaskByIndex(taskIndex);
    return {
      label: "Task",
      sentence: ["Completed ", thing(task?.name ?? "Unknown Task")],
      note: task?.description,
    };
  },
  quest_completed: ({ data: { questId } }): Story => {
    const quest = getQuestById(questId);
    const points = quest?.points ?? 0;
    return {
      label: `${points} ${points === 1 ? "pt" : "pts"}`,
      sentence: ["Completed ", thing(quest?.name ?? "Unknown")],
      wikiPage: quest?.name,
    };
  },
  maxed: (): Story => ({
    label: "Maxed",
    sentence: ["Max Total Level"],
    isMilestone: true,
  }),
  pet_obtained: ({ data: { itemId, count } }): Story => ({
    label: count > 1 ? `Pet x${count}` : "Pet",
    sentence: [
      `Received a ${count > 1 ? "duplicate" : "new"} pet `,
      thing(itemName(itemId)),
    ],
    wikiPage: itemName(itemId),
  }),
  valuable_drop: ({ data: { value }, itemName }): Story => ({
    label: formatAmount(value),
    sentence: [
      "Received ",
      itemName ? thing(itemName) : "a valuable drop",
      " worth ",
      thing(`${withCommas(value)}\u00a0gp`),
    ],
    wikiPage: itemName,
  }),
});
