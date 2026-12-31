import diariesIcon from "#assets/icons/achievement-diaries.png";
import questsIcon from "#assets/icons/quest.png";
import questionMarkImage from "#assets/misc/question-mark.png";
import type { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import {
  COLLECTION_LOG_ITEMS,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
} from "@runeprofile/runescape";

import { Activity } from "../../api/activity.ts";
import type { ApiUnavailable } from "../../api/api.ts";
import type { ItemAtlas } from "../../api/item-atlas.ts";
import { GameIcon } from "../../components/game-icon.ts";
import { ItemIcon } from "../../components/item-icon.ts";
import {
  caTierIcon,
  hiscoreIcon,
  largeSkillIcon,
  miscIcon,
} from "../../components/sprites.ts";

interface Picture {
  readonly name: string;
  readonly itemId?: number;
  readonly src?: string | undefined;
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
  }),
  quest_completed: (): Picture => ({ name: "Quest", src: questsIcon }),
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
    readonly atlas: AsyncResult.AsyncResult<ItemAtlas, ApiUnavailable>;
    readonly itemSize: number;
    readonly iconSize: number;
    readonly class?: string;
  },
) => {
  const { activity, atlas, itemSize, iconSize } = options;
  const { itemId, name, src } = pictureOf(activity);
  return itemId === undefined
    ? GameIcon(h, { src, alt: name, size: iconSize, class: options.class })
    : ItemIcon(h, {
        atlas,
        id: itemId,
        name,
        size: itemSize,
        class: options.class,
      });
};
