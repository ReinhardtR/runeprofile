import { Array } from "effect";

import {
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
} from "@runeprofile/runescape/achievement-diaries";
import { abbreviate } from "@runeprofile/runescape/activity-filters";
import {
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
} from "@runeprofile/runescape/combat-achievements";
import { getKcBossName } from "@runeprofile/runescape/kc-milestones";
import {
  getQuestById,
  getQuestDifficultyName,
} from "@runeprofile/runescape/quests";

import { itemIconOf, itemLabelOf } from "../activity-links.ts";
import { Topic } from "../topics.ts";
import { withCommas } from "../with-commas.ts";
import assets from "./card-assets.json";
import hiscoreIcons from "./hiscore-icons.json";

export type Color = readonly [red: number, green: number, blue: number];

/** Of a list, every letter has the next one. */
export type TextColor = string | ReadonlyArray<string>;

export interface Theme {
  readonly accent: Color;
  /** Accents can be too dark to read a name in. */
  readonly nameColor: TextColor;
  readonly subtitleColor?: TextColor;
  /** For the big moments: a stronger background. */
  readonly isFlashy?: boolean;
  /** Along the left side. */
  readonly edge?: string;
  /** Over the whole background. */
  readonly sheen?: string;
}

interface Content {
  readonly theme: Theme;
  /** What the player did, for those who can't see the card. */
  readonly verb: string;
  readonly title: string;
}

export interface OneContent extends Content {
  readonly icon: string;
  readonly subtitle: string;
  /** Only numbers: a word next to the title leaves too little room for it. */
  readonly value?: string;
}

export interface ManyContent extends Content {
  readonly tiles: ReadonlyArray<{
    readonly icon: string;
    /** Isn't on the card itself. */
    readonly name: string;
    readonly value?: string;
  }>;
}

export type CardContent = OneContent | ManyContent;

export const png = (base64: string) => `data:image/png;base64,${base64}`;

const pngIn = (icons: { readonly [name: string]: string }, name: string) => {
  const icon = Object.hasOwn(icons, name) ? icons[name] : undefined;
  return icon === undefined ? undefined : png(icon);
};

/** For the rarest: drops of 100m+, maxing, and the Grandmaster tier. */
const PEARL: Theme = {
  accent: [205, 190, 255],
  nameColor: ["#a5ecff", "#dcb8ff", "#ffb8e0", "#b8ffdf"],
  isFlashy: true,
  edge: "linear-gradient(to bottom, rgba(110,235,255,1), rgba(205,130,255,0.95), rgba(255,125,205,0.95), rgba(125,255,205,0.9))",
  sheen:
    "linear-gradient(115deg, rgba(0,0,0,0) 22%, rgba(120,225,255,0.12) 34%, rgba(210,140,255,0.13) 46%, rgba(255,150,215,0.12) 58%, rgba(140,255,215,0.10) 70%, rgba(0,0,0,0) 82%)",
};
const PEARL_VALUE: Theme = {
  ...PEARL,
  subtitleColor: ["#7ee7ff", "#cf8cff", "#ff8cd2", "#8cffd2"],
};

/** A step below that. */
const PET: Theme = {
  accent: [255, 140, 105],
  nameColor: "#ffc2a6",
  subtitleColor: "#ffab85",
  isFlashy: true,
  edge: "linear-gradient(to bottom, rgb(255,200,90), rgb(255,130,90), rgb(240,80,150), rgb(150,90,255))",
  sheen:
    "linear-gradient(115deg, rgba(0,0,0,0) 16%, rgba(255,200,90,0.13) 30%, rgba(255,130,90,0.17) 45%, rgba(240,80,150,0.17) 60%, rgba(150,90,255,0.15) 76%, rgba(0,0,0,0) 92%)",
};

const PINK_DROP: Theme = {
  accent: [255, 0, 110],
  nameColor: "#ff6eb2",
  subtitleColor: "#ff5ca8",
};
const GOLD_DROP: Theme = {
  accent: [255, 215, 0],
  nameColor: "#ffd700",
  subtitleColor: "#ffd700",
};
const YELLOW: Theme = { accent: [255, 255, 0], nameColor: "#ffff00" };
const ORANGE: Theme = { accent: [255, 152, 31], nameColor: "#ffb84d" };
const BLUE: Theme = { accent: [95, 168, 255], nameColor: "#8cc3ff" };
const PURPLE: Theme = { accent: [124, 111, 255], nameColor: "#b3a8ff" };
const RED: Theme = { accent: [227, 69, 69], nameColor: "#ff8578" };
const GOLD: Theme = { accent: [232, 179, 76], nameColor: "#f2ce63" };
const TEAL: Theme = { accent: [45, 212, 191], nameColor: "#7eeadb" };

const dropThemeOf = (value: number) => {
  if (value >= 100_000_000) return PEARL_VALUE;
  return value >= 10_000_000 ? PINK_DROP : GOLD_DROP;
};

export const logo = png(assets.logo);

const skillIconOf = (skill: string) =>
  pngIn(assets.skillIcons, skill.toLowerCase()) ?? logo;

const tierIconOf = (tierId: number | undefined) =>
  pngIn(assets.caTierIcons, String(tierId)) ?? png(assets.caIcon);

const MAX_XP = 200_000_000;
const GRANDMASTER = 6;

export const cardContentOf: (topic: Topic) => CardContent = Topic.match({
  valuable_drop: ({ data: { itemId, value } }) => ({
    theme: dropThemeOf(value),
    verb: "received a valuable drop",
    icon: itemIconOf(itemId),
    title: itemLabelOf(itemId),
    subtitle: `${withCommas(value)} gp`,
  }),
  new_item_obtained: ({ data: { itemId } }) => ({
    theme: ORANGE,
    verb: "filled a collection log slot",
    icon: itemIconOf(itemId),
    title: itemLabelOf(itemId),
    subtitle: "New collection log item",
  }),
  pet_obtained: ({ data: { itemId, count } }) => ({
    theme: PET,
    icon: itemIconOf(itemId),
    title: itemLabelOf(itemId),
    ...(count > 1
      ? {
          verb: "received a duplicate pet",
          subtitle: "Duplicate pet!",
          value: `x${count}`,
        }
      : { verb: "received a new pet", subtitle: "New pet!" }),
  }),
  level_up: ({ data: { name, level } }) => ({
    theme: YELLOW,
    verb: "reached a new level",
    icon: skillIconOf(name),
    title: name,
    subtitle: `Level ${level}`,
    value: String(level),
  }),
  xp_milestone: ({ data: { name, xp } }) => ({
    theme: xp >= MAX_XP ? PEARL_VALUE : BLUE,
    verb: xp >= MAX_XP ? "maxed a skill's XP" : "hit an XP milestone",
    icon: skillIconOf(name),
    title: name,
    subtitle: `${withCommas(xp)} XP`,
    value: abbreviate(xp),
  }),
  kc_milestone: ({ data: { boss, kc } }) => {
    // "Theatre of Blood: Hard Mode" doesn't fit next to the number.
    const [title = boss, mode] = getKcBossName(boss).split(": ");
    const isFirst = kc === 1;
    const kills = isFirst ? "First KC" : "Kill count";
    return {
      theme: TEAL,
      verb: isFirst ? "got a first kill" : "hit a KC milestone",
      icon: pngIn(hiscoreIcons, boss) ?? logo,
      title,
      subtitle: mode ? `${isFirst ? "First " : ""}${mode} KC` : kills,
      value: kc >= 10_000 ? abbreviate(kc) : withCommas(kc),
    };
  },
  quest_completed: ({ data: { questId } }) => {
    const quest = getQuestById(questId);
    const difficulty = quest && getQuestDifficultyName(quest.difficulty);
    const points = quest?.points === 1 ? "Quest Point" : "Quest Points";
    const known = [
      ...(difficulty ? [`${difficulty} quest`] : []),
      ...(quest?.points ? [`+${quest.points} ${points}`] : []),
    ];
    return {
      theme: PURPLE,
      verb: "completed a quest",
      icon: png(assets.questIcon),
      title: quest?.name ?? "Unknown Quest",
      subtitle: known.join(", ") || "Quest complete",
    };
  },
  achievement_diary_tier_completed: ({ data: { areaId, tier } }) => {
    const area = getAchievementDiaryAreaName(areaId) ?? "Unknown";
    return {
      theme: GOLD,
      verb: "completed a diary tier",
      icon: png(assets.diaryIcon),
      title: `${area} ${getAchievementDiaryTierName(tier) ?? "Unknown"}`,
      subtitle: "Achievement Diary",
    };
  },
  combat_achievement_tier_completed: ({ data: { tierId } }) => {
    const title = getCombatAchievementTierName(tierId) ?? "Unknown";
    return {
      theme: RED,
      verb: "completed a CA tier",
      icon: tierIconOf(tierId),
      title,
      subtitle: `Every ${title} task complete`,
    };
  },
  combat_achievement_tier_reached: ({ data: { tierId } }) => {
    const title = getCombatAchievementTierName(tierId) ?? "Unknown";
    return {
      theme: tierId >= GRANDMASTER ? PEARL : RED,
      verb: "reached a new CA tier",
      icon: tierIconOf(tierId),
      title,
      subtitle: `Unlocked ${title} tier rewards`,
    };
  },
  combat_achievement_task_completed: ({ data: { taskIndex } }) => {
    const task = getCombatAchievementTaskByIndex(taskIndex);
    const tier = task && getCombatAchievementTierName(task.tierId);
    return {
      theme: RED,
      verb: "completed a combat task",
      icon: tierIconOf(task?.tierId),
      title: task?.name ?? "Unknown Task",
      subtitle: `${tier ?? "Unknown"} task`,
    };
  },
  maxed: () => ({
    theme: PEARL,
    verb: "achieved max total level",
    icon: png(assets.maxCapeIcon),
    title: "Maxed",
    subtitle: "All skills 99",
    value: "2,277",
  }),
  many_items: ({ activities }) => ({
    theme: ORANGE,
    verb: `filled ${activities.length} collection log slots`,
    title: "New log slots",
    tiles: activities.map(({ data: { itemId } }) => ({
      icon: itemIconOf(itemId),
      name: itemLabelOf(itemId),
    })),
  }),
  many_levels: ({ activities }) => ({
    theme: YELLOW,
    verb: `reached ${activities.length} new levels`,
    title: "Levels",
    tiles: activities.map(({ data: { name, level } }) => ({
      icon: skillIconOf(name),
      name: `${name} ${level}`,
      value: String(level),
    })),
  }),
});

/** What Discord takes as the description of an image. */
const MAX_ALT = 1024;

/** The card in words, with as many of its names as fit. */
export const altOf = (username: string, content: CardContent) => {
  const start = `${username} ${content.verb}`;
  if (!("tiles" in content)) return start;
  const names = content.tiles.map(({ name }) => name);
  const without = (left: number) => {
    const shown = names.slice(0, names.length - left).join(", ");
    return `${start}: ${shown}${left > 0 ? ` and ${left} more` : ""}`;
  };
  return (
    Array.makeBy(names.length, without).find(
      (text) => text.length <= MAX_ALT,
    ) ?? start
  );
};
