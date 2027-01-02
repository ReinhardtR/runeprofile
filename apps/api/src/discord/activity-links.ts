import { droppedItemNameOf } from "@runeprofile/domain/item-names";
import {
  COLLECTION_LOG_TABS,
  type CollectionLogPage,
  getHiscoreKillCounts,
} from "@runeprofile/runescape/collection-log";
import { getCombatAchievementTaskByIndex } from "@runeprofile/runescape/combat-achievements";

import { profileUrl } from "../platform/site.ts";
import { Topic } from "./topics.ts";

export const itemLabelOf = (itemId: number) =>
  droppedItemNameOf(itemId) ?? `Unknown Item (${itemId})`;

export const itemIconOf = (itemId: number) =>
  `https://cdn.runeprofile.com/item/${itemId}.png`;

/** The first page of the collection log that has it. */
const pageOfItem = new Map<number, CollectionLogPage>();
const pageOfBoss = new Map<string, CollectionLogPage>();
for (const page of COLLECTION_LOG_TABS.flatMap(({ pages }) => pages)) {
  for (const itemId of page.items) {
    if (!pageOfItem.has(itemId)) pageOfItem.set(itemId, page);
  }
  for (const [boss] of getHiscoreKillCounts(page)) {
    if (!pageOfBoss.has(boss)) pageOfBoss.set(boss, page);
  }
}

/** Something only that boss drops, usually its pet. */
export const itemOfBoss = (boss: string) => pageOfBoss.get(boss)?.items[0];

const toPage = (page: CollectionLogPage | undefined) =>
  page ? `?page=${encodeURIComponent(page.name.toLowerCase())}` : "";

const toItem = ({ data }: { readonly data: { readonly itemId: number } }) =>
  toPage(pageOfItem.get(data.itemId));
const toSkills = () => "?tab=skills";
const toTier = (tierId: number) => `?tab=cas&ca-tier=${tierId}`;

const searchOf = Topic.match({
  new_item_obtained: toItem,
  pet_obtained: toItem,
  valuable_drop: toItem,
  level_up: toSkills,
  xp_milestone: toSkills,
  maxed: toSkills,
  kc_milestone: ({ data }) => toPage(pageOfBoss.get(data.boss)),
  quest_completed: () => "?tab=quests",
  achievement_diary_tier_completed: () => "?tab=diaries",
  combat_achievement_tier_completed: ({ data }) => toTier(data.tierId),
  combat_achievement_tier_reached: ({ data }) => toTier(data.tierId),
  combat_achievement_task_completed: ({ data }) => {
    const task = getCombatAchievementTaskByIndex(data.taskIndex);
    return task ? toTier(task.tierId) : "?tab=cas";
  },
  many_items: () => "",
  many_levels: toSkills,
});

/** The part of the player's profile that shows it. */
export const linkTo = (username: string, topic: Topic) =>
  `${profileUrl(username)}${searchOf(topic)}`;
