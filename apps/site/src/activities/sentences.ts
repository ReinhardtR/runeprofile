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
import { type Phrase, linked, thing } from "./phrases.ts";

const GRANDMASTER = 6;

type Sentence = ReadonlyArray<Phrase>;

/** What a player did, on a page of their own. */
export const sentenceOf = Activity.match({
  new_item_obtained: ({ data }): Sentence => [
    "Obtained",
    linked(itemName(data.itemId)),
  ],
  level_up: ({ data: { name, level } }): Sentence => [
    "Reached level",
    thing(`${level} in ${name}`),
  ],
  xp_milestone: ({ data: { name, xp } }): Sentence => [
    "Reached",
    {
      thing: `${formatAmount(xp)} XP in ${name}`,
      isMilestone: xp >= MAX_SKILL_XP,
    },
  ],
  kc_milestone: ({ data: { boss, kc } }): Sentence => [
    kc === 1 ? "Got" : "Reached",
    thing(
      `${kc === 1 ? "first" : withCommas(kc)} KC at ${getKcBossName(boss)}`,
    ),
  ],
  achievement_diary_tier_completed: ({ data: { areaId, tier } }): Sentence => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    const name = getAchievementDiaryTierName(tier) ?? "Unknown";
    return ["Completed the", thing(`${name} diary in ${area}`)];
  },
  combat_achievement_tier_completed: (): Sentence | undefined => undefined,
  combat_achievement_tier_reached: ({ data: { tierId } }): Sentence => [
    "Reached the",
    {
      thing: `${tierName(tierId)} Combat Achievement Tier`,
      isMilestone: tierId === GRANDMASTER,
    },
  ],
  combat_achievement_task_completed: ({ data: { taskIndex } }): Sentence => [
    "Completed",
    thing(getCombatAchievementTaskByIndex(taskIndex)?.name ?? "Unknown Task"),
  ],
  quest_completed: ({ data: { questId } }): Sentence => {
    const quest = getQuestById(questId);
    return ["Completed", quest ? linked(quest.name) : thing("Unknown")];
  },
  maxed: (): Sentence => [{ thing: "Maxed", isMilestone: true }, "all skills."],
  pet_obtained: ({ data: { itemId, count } }): Sentence => [
    count > 1 ? "Received a duplicate pet" : "Received a new pet",
    linked(itemName(itemId)),
    ...(count > 1 ? [thing(`(x${count})`)] : []),
  ],
  valuable_drop: ({ data: { value }, itemName }): Sentence => [
    "Received",
    itemName ? linked(itemName) : "a valuable drop",
    "worth",
    thing(`${withCommas(value)} gp`),
  ],
});

/** The same after someone's name. */
export const sentenceAfterName = (activity: Activity): Sentence | undefined => {
  if (activity.type === "maxed") {
    return ["has", { thing: "Maxed", isMilestone: true }, "all skills."];
  }
  const [verb, ...rest] = sentenceOf(activity) ?? [];
  if (typeof verb !== "string") return undefined;
  return [verb === "Got" ? "got their" : verb.toLowerCase(), ...rest];
};
