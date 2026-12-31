import diariesIcon from "#assets/icons/achievement-diaries.png";
import questsIcon from "#assets/icons/quest.png";
import questionMarkImage from "#assets/misc/question-mark.png";
import type { Html } from "effect/ui/html";

import {
  COLLECTION_LOG_ITEMS,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
} from "@runeprofile/runescape";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { GameIcon } from "../components/game-icon.ts";
import { ItemIcon } from "../components/item-icon.ts";
import {
  caTierIcon,
  hiscoreIcon,
  largeSkillIcon,
  miscIcon,
} from "../components/sprites.ts";
import { Activity } from "./activity.ts";

interface Picture {
  readonly name: string;
  readonly itemId?: number;
  readonly src?: string | undefined;
  readonly isSmooth?: boolean;
}

export const itemName = (itemId: number) =>
  COLLECTION_LOG_ITEMS[itemId] ?? "Unknown";

export const tierName = (tierId: number) =>
  getCombatAchievementTierName(tierId) ?? "Unknown";

const item = (itemId: number, name = itemName(itemId)): Picture => ({
  name,
  itemId,
});
const skill = (name: string): Picture => ({
  name,
  src: largeSkillIcon(name.toLowerCase()),
});
const tier = (tierId: number | undefined): Picture => ({
  name: tierId === undefined ? "Combat Achievement" : tierName(tierId),
  src: caTierIcon(`${tierId}`) ?? questionMarkImage,
});

const pictureOf = Activity.match({
  level_up: ({ data }) => skill(data.name),
  xp_milestone: ({ data }) => skill(data.name),
  new_item_obtained: ({ data }) => item(data.itemId),
  pet_obtained: ({ data }) => item(data.itemId),
  valuable_drop: ({ data, itemName }) =>
    item(data.itemId, itemName ?? "Valuable drop"),
  kc_milestone: ({ data }): Picture => ({
    name: getKcBossName(data.boss),
    src: hiscoreIcon(data.boss),
  }),
  achievement_diary_tier_completed: (): Picture => ({
    name: "Achievement Diary",
    src: diariesIcon,
    isSmooth: true,
  }),
  quest_completed: (): Picture => ({
    name: "Quest",
    src: questsIcon,
    isSmooth: true,
  }),
  combat_achievement_tier_completed: ({ data }) => tier(data.tierId),
  combat_achievement_tier_reached: ({ data }) => tier(data.tierId),
  combat_achievement_task_completed: ({ data }) =>
    tier(getCombatAchievementTaskByIndex(data.taskIndex)?.tierId),
  maxed: (): Picture => ({ name: "Max cape", src: miscIcon("max_cape") }),
});

/** What an activity was about: the item, the skill, the boss. */
export const ActivityPicture = <M>(
  h: Html.H<M>,
  options: {
    readonly activity: Activity;
    readonly atlas: ItemAtlasResult;
    readonly itemSize: number;
    readonly iconSize: number;
    readonly class?: string | undefined;
  },
) => {
  const { activity, atlas, itemSize, iconSize } = options;
  const { itemId, name, src, isSmooth } = pictureOf(activity);
  return itemId === undefined
    ? GameIcon(h, {
        src,
        alt: name,
        size: iconSize,
        isSmooth,
        class: options.class,
      })
    : ItemIcon(h, {
        atlas,
        id: itemId,
        name,
        size: itemSize,
        class: options.class,
      });
};

const SMALLER: ReadonlySet<Activity["type"]> = new Set([
  "level_up",
  "xp_milestone",
  "kc_milestone",
  "quest_completed",
]);

/** The same in front of a sentence about it. */
export const FeedPicture = <M>(
  h: Html.H<M>,
  options: { readonly activity: Activity; readonly atlas: ItemAtlasResult },
) => {
  const { activity } = options;
  const isItem = pictureOf(activity).itemId !== undefined;
  return ActivityPicture(h, {
    ...options,
    itemSize: 36,
    iconSize: SMALLER.has(activity.type) ? 26 : 28,
    class: isItem ? "drop-shadow-2xl" : "drop-shadow-solid-sm",
  });
};
