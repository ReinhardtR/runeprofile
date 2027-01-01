import { Component } from "effect/ui";

import type { ActivityType } from "@runeprofile/domain/activity";
import {
  ACHIEVEMENT_DIARIES,
  ACHIEVEMENT_DIARY_TIER_NAMES,
  COLLECTION_LOG_ITEMS,
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TIERS,
  KC_MILESTONE_BOSSES,
  PETS,
  QUESTS,
  SKILLS,
  getCombatAchievementTaskByIndex,
  getKcBossName,
} from "@runeprofile/runescape";
import { pickField } from "@runeprofile/ui/pick-field";
import { caTierIcon, hiscoreIcon, skillIcon } from "@runeprofile/ui/sprites";

import diaryIcon from "../../../site/src/assets/icons/achievement-diaries.png";
import questIcon from "../../../site/src/assets/icons/quest.png";
import { itemPicture } from "../components/item-icon.ts";

const numbered = (label: string, value: number | string) => ({
  value: `${value}`,
  label,
});

const LogItemField = pickField({
  name: "LogItemField",
  items: Object.entries(COLLECTION_LOG_ITEMS).map(([itemId, name]) =>
    numbered(name, itemId),
  ),
  iconOf: itemPicture,
});

const PetField = pickField({
  name: "PetField",
  items: PETS.map(({ itemId, name }) => numbered(name, itemId)),
  iconOf: itemPicture,
});

const QuestField = pickField({
  name: "QuestField",
  items: QUESTS.map(({ id, name }) => numbered(name, id)),
  iconOf: () => questIcon,
});

const TaskField = pickField({
  name: "TaskField",
  items: COMBAT_ACHIEVEMENT_TASKS.map(({ index, name }) =>
    numbered(name, index),
  ),
  iconOf: (index) =>
    caTierIcon(`${getCombatAchievementTaskByIndex(Number(index))?.tierId}`),
});

const CombatTierField = pickField({
  name: "CombatTierField",
  items: COMBAT_ACHIEVEMENT_TIERS.map(({ id, name }) => numbered(name, id)),
  iconOf: caTierIcon,
});

const DiaryField = pickField({
  name: "DiaryField",
  items: ACHIEVEMENT_DIARIES.map(({ id, name }) => numbered(name, id)),
  iconOf: () => diaryIcon,
});

const DiaryTierField = pickField({
  name: "DiaryTierField",
  items: ACHIEVEMENT_DIARY_TIER_NAMES.map(numbered),
});

const SkillField = pickField({
  name: "SkillField",
  items: ["Overall", ...SKILLS].map((name) => ({ value: name, label: name })),
  iconOf: (name) => skillIcon(name.toLowerCase()),
});

const BossField = pickField({
  name: "BossField",
  items: Array.from(KC_MILESTONE_BOSSES.keys(), (boss) => ({
    value: boss,
    label: getKcBossName(boss),
  })),
  iconOf: hiscoreIcon,
});

/** Its list is too long to load on every visit. */
export const DropField = Component.lazy("DropField", () =>
  import("./drop-field.ts").then((module) => module.DropField),
);

const FIELDS: Readonly<Record<string, typeof QuestField>> = {
  name: SkillField,
  itemId: LogItemField,
  areaId: DiaryField,
  tier: DiaryTierField,
  tierId: CombatTierField,
  taskIndex: TaskField,
  questId: QuestField,
  boss: BossField,
};

/** For what has a name in the game. Nothing for an amount. */
export const pickFieldFor = (type: ActivityType, name: string) =>
  type === "pet_obtained" && name === "itemId" ? PetField : FIELDS[name];
