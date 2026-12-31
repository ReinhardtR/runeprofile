import { Record } from "effect";

import { getAchievementDiaryTierTaskCount } from "@runeprofile/runescape/achievement-diaries";
import {
  type CombatAchievementAccount,
  calculateCombatAchievementPoints,
  decodeCombatAchievements,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierReached,
  legacy_calculateCombatAchievementPoints,
} from "@runeprofile/runescape/combat-achievements";
import { isPet } from "@runeprofile/runescape/pets";
import { QuestState, getQuestById } from "@runeprofile/runescape/quests";
import {
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  SKILLS,
} from "@runeprofile/runescape/skills";
import { getLevelFromXP } from "@runeprofile/runescape/xp";

import type { Activity } from "./activity.ts";
import type { Change, Changes, Numbers, Progress } from "./progress.ts";

type Activities = ReadonlyArray<Activity>;

const LEVELS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 99];

const levelUps = (skills: Changes["skills"]): Activities =>
  skills.flatMap(({ id: name, from, to }) => {
    const before = getLevelFromXP(from);
    const now = getLevelFromXP(to);
    const level = LEVELS.findLast((step) => before < step && now >= step);
    return level ? [{ type: "level_up", data: { name, level } }] : [];
  });

const FIRST_XP_MILESTONE = 15_000_000;
const XP_MILESTONE_EVERY = 5_000_000;

const xpMilestones = (skills: Changes["skills"]): Activities =>
  skills.flatMap(({ id: name, from, to }) => {
    const xp =
      Math.floor(Math.min(to, MAX_SKILL_XP) / XP_MILESTONE_EVERY) *
      XP_MILESTONE_EVERY;
    return xp >= FIRST_XP_MILESTONE && from < xp
      ? [{ type: "xp_milestone", data: { name, xp } }]
      : [];
  });

/**
 * Many items for someone with only a few is someone who opened their log for
 * the first time. The website dates their items the same way: see
 * `getBulkImportTimestamps` there.
 */
const MIN_ITEMS_BEFORE = 10;
const MAX_NEW_ITEMS = 10;

const newItems = (saved: Progress, items: Changes["items"]) =>
  saved.items.length < MIN_ITEMS_BEFORE && items.length > MAX_NEW_ITEMS
    ? []
    : items.filter(({ from, to }) => from <= 0 && to > 0);

const petOf = ({ id: itemId, to: count }: Change): Activities =>
  isPet(itemId) ? [{ type: "pet_obtained", data: { itemId, count } }] : [];

const itemActivities = (
  saved: Progress,
  items: Changes["items"],
): Activities => {
  const added = newItems(saved, items);
  return [
    ...added.map(({ id: itemId }): Activity => ({
      type: "new_item_obtained",
      data: { itemId },
    })),
    // One, also when the log already has more of them: that marks a first pet.
    ...added.flatMap((item) => petOf({ ...item, to: 1 })),
  ];
};

const diaryActivities = (diaryTiers: Changes["diaryTiers"]): Activities =>
  diaryTiers.flatMap(({ id, from, to }) => {
    const areaId = Math.floor(id / 10);
    const tier = id % 10;
    const tasks = getAchievementDiaryTierTaskCount(areaId, tier);
    return tasks !== undefined && from < tasks && to >= tasks
      ? [{ type: "achievement_diary_tier_completed", data: { areaId, tier } }]
      : [];
  });

/** More is someone who was away for long, not someone on a roll. */
const MAX_COMBAT_TASKS = 20;

const combatTasks = (before: Numbers, now: Numbers): Activities => {
  const done = new Set(decodeCombatAchievements(before));
  const added = decodeCombatAchievements(now).filter(
    (taskIndex) => !done.has(taskIndex),
  );
  if (added.length > MAX_COMBAT_TASKS) return [];
  return added
    .filter((taskIndex) => getCombatAchievementTaskByIndex(taskIndex))
    .map((taskIndex) => ({
      type: "combat_achievement_task_completed",
      data: { taskIndex },
    }));
};

const combatActivities = (
  saved: Progress,
  now: Changes["combatVarps"],
  account: CombatAchievementAccount,
): Activities => {
  if (now === null) return [];
  const pointsOf = (varps: Numbers) =>
    calculateCombatAchievementPoints(decodeCombatAchievements(varps), account);
  const varps = saved.combatAchievementVarps;
  // Some players have empty varps, which says nothing about their tasks.
  const before = varps && !Record.isEmptyRecord(varps) ? varps : null;
  // The first time, all tasks would look new. What older plugins sent is good
  // enough to know the tier.
  const pointsBefore = before
    ? pointsOf(before)
    : legacy_calculateCombatAchievementPoints([
        ...saved.combatAchievementTiers,
      ]);
  const points = pointsOf(now);
  const tierBefore = getCombatAchievementTierReached(pointsBefore, account);
  const tierId = getCombatAchievementTierReached(points, account);
  const isReached =
    tierId !== null &&
    tierId !== tierBefore &&
    (before === null || points > pointsBefore);
  return [
    ...(before ? combatTasks(before, now) : []),
    ...(isReached
      ? [{ type: "combat_achievement_tier_reached", data: { tierId } } as const]
      : []),
  ];
};

/**
 * Learning the Ropes was marked as done for everyone when it came out. New
 * players do it before they can have a profile.
 */
const LEARNING_THE_ROPES = 9643;

const questActivities = (quests: Changes["quests"]): Activities =>
  quests
    .filter(
      ({ id, from, to }) =>
        from !== QuestState.FINISHED &&
        to === QuestState.FINISHED &&
        id !== LEARNING_THE_ROPES &&
        getQuestById(id) !== undefined,
    )
    .map(({ id: questId }) => ({ type: "quest_completed", data: { questId } }));

const isMaxed = (xp: number) => getLevelFromXP(xp) >= MAX_SKILL_LEVEL;

const maxed = (
  saved: Pick<Progress, "skills">,
  skills: Changes["skills"],
): Activities => {
  const xp = new Map(saved.skills.map((skill) => [skill.name, skill.xp]));
  const areAllMaxed = () => SKILLS.every((name) => isMaxed(xp.get(name) ?? 0));
  if (areAllMaxed()) return [];
  for (const { id, to } of skills) xp.set(id, to);
  return areAllMaxed() ? [{ type: "maxed", data: {} }] : [];
};

/** What a player did when only their XP is known. */
export const skillActivitiesIn = (
  saved: Pick<Progress, "skills">,
  skills: Changes["skills"],
): Activities => [
  ...levelUps(skills),
  ...xpMilestones(skills),
  ...maxed(saved, skills),
];

/** What the changes of a sync say that a player did just now. */
export const activitiesIn = (
  saved: Progress,
  changes: Changes,
  account: CombatAchievementAccount,
  /** Then old items can look new. */
  { areItemsReplaced }: { readonly areItemsReplaced: boolean },
): Activities => [
  ...levelUps(changes.skills),
  ...xpMilestones(changes.skills),
  ...(areItemsReplaced ? [] : itemActivities(saved, changes.items)),
  ...diaryActivities(changes.diaryTiers),
  ...combatActivities(saved, changes.combatVarps, account),
  ...questActivities(changes.quests),
  ...maxed(saved, changes.skills),
];

/**
 * Pets that someone got again. Only loot tells: a pet that the log has more of
 * can be from months ago.
 */
export const petsAmong = (loot: ReadonlyArray<Change>): Activities =>
  loot.flatMap(petOf);
