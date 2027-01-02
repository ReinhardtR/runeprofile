import type { AccountType } from "@runeprofile/domain/account";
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
import { getQuestById } from "@runeprofile/runescape/quests";

import {
  itemIconOf,
  itemLabelOf,
  itemOfBoss,
  linkTo,
} from "./activity-links.ts";
import { isPublicBot } from "./discord-bot.ts";
import { Topic } from "./topics.ts";
import { withCommas } from "./with-commas.ts";

/** Emojis belong to a bot, so each has its own. By account type. */
const EMOJIS: { readonly [accountType: number]: string } = {
  1: "<:ironman:1460990252456870013>",
  2: "<:ultimate_ironman:1460990284157681664>",
  3: "<:hardcore_ironman:1460990273407422693>",
  4: "<:group_ironman:1460990295750742087>",
  5: "<:hardcore_group_ironman:1460990312527691786>",
  6: "<:unranked_group_ironman:1460990324607418453>",
  7: "<:hardcore_main:1567230314827223231>",
};
const DEVELOPMENT_EMOJIS: typeof EMOJIS = {
  1: "<:ironman:1426652503243493519>",
  2: "<:ultimate_ironman:1426652465465528460>",
  3: "<:hardcore_ironman:1426652414693343344>",
  4: "<:group_ironman:1426652372054315161>",
  5: "<:hardcore_group_ironman:1426652397274529892>",
  6: "<:unranked_group_ironman:1426652448118013993>",
  7: "<:hardcore_main:1567230502606213150>",
};

const wikiImage = (name: string) =>
  `https://oldschool.runescape.wiki/images/${name}.png`;

const skillIconOf = (skill: string) =>
  wikiImage(
    `${skill.charAt(0).toUpperCase()}${skill.slice(1).toLowerCase()}_icon`,
  );

const bossIconOf = (boss: string) => {
  const itemId = itemOfBoss(boss);
  return itemId === undefined ? skillIconOf("Slayer") : itemIconOf(itemId);
};

const tierNameOf = (tierId: number | undefined) =>
  (tierId === undefined ? undefined : getCombatAchievementTierName(tierId)) ??
  "Unknown";

const combatIconOf = (tierName: string) =>
  wikiImage(`Combat_Achievements_-_${tierName.toLowerCase()}_tier_icon`);

const GREEN = 0x00ff00;
const RED = 0xef4444;
const GOLD = 0xffd700;
const PINK = 0xff006e;

const embedContentOf = Topic.match({
  new_item_obtained: ({ data: { itemId } }) => ({
    description: `**${itemLabelOf(itemId)}**`,
    icon: itemIconOf(itemId),
    footer: "Collection Log",
    color: GREEN,
  }),
  pet_obtained: ({ data: { itemId, count } }) => ({
    description: `**${itemLabelOf(itemId)}**${count > 1 ? ` (duplicate, x${count})` : ""}`,
    icon: itemIconOf(itemId),
    footer: "Pet",
    color: 0x4ade80,
  }),
  valuable_drop: ({ data: { itemId, value } }) => ({
    description: `**${itemLabelOf(itemId)}** (${withCommas(value)} gp)`,
    icon: itemIconOf(itemId),
    footer: "Valuable Drop",
    color: value >= 10_000_000 ? PINK : GOLD,
  }),
  level_up: ({ data: { name, level } }) => ({
    description: `Reached level **${level}** in **${name}**`,
    icon: skillIconOf(name),
    footer: "Level Up",
    color: GREEN,
  }),
  xp_milestone: ({ data: { name, xp } }) => ({
    description: `Reached **${abbreviate(xp)} XP** in **${name}**`,
    icon: skillIconOf(name),
    footer: "XP Milestone",
    color: 0x3498db,
  }),
  kc_milestone: ({ data: { boss, kc } }) => ({
    description:
      kc === 1
        ? `Got their **first KC** at **${getKcBossName(boss)}**`
        : `Reached **${withCommas(kc)} KC** at **${getKcBossName(boss)}**`,
    icon: bossIconOf(boss),
    footer: "KC Milestone",
    color: 0x2dd4bf,
  }),
  quest_completed: ({ data: { questId } }) => ({
    description: `Completed **${getQuestById(questId)?.name ?? "Unknown Quest"}**`,
    icon: wikiImage("Quest_point_icon"),
    footer: "Quest",
    color: 0x00ced1,
  }),
  achievement_diary_tier_completed: ({ data: { areaId, tier } }) => ({
    description: `Completed the **${getAchievementDiaryTierName(tier) ?? "Unknown"}** diary in **${getAchievementDiaryAreaName(areaId) ?? "Unknown"}**`,
    icon: wikiImage("Achievement_Diaries_icon"),
    footer: "Achievement Diary",
    color: 0xf59e0b,
  }),
  combat_achievement_tier_completed: ({ data: { tierId } }) => ({
    description: `Completed all **${tierNameOf(tierId)}** Combat Achievements`,
    icon: combatIconOf(tierNameOf(tierId)),
    footer: "Combat Achievement Tier",
    color: RED,
  }),
  combat_achievement_tier_reached: ({ data: { tierId } }) => ({
    description: `Reached the **${tierNameOf(tierId)}** Combat Achievement Tier`,
    icon: combatIconOf(tierNameOf(tierId)),
    footer: "Combat Achievement Tier",
    color: RED,
  }),
  combat_achievement_task_completed: ({ data: { taskIndex } }) => {
    const task = getCombatAchievementTaskByIndex(taskIndex);
    return {
      description: task
        ? `**${task.name}**\n*${task.description}*`
        : "**Unknown Task**",
      icon: combatIconOf(tierNameOf(task?.tierId)),
      footer: "Combat Achievement Task",
      color: RED,
    };
  },
  maxed: () => ({
    description: "Has **Maxed** all skills! 🎉",
    icon: wikiImage("Max_cape_detail"),
    footer: "Maxed",
    color: GOLD,
  }),
  many_items: ({ activities }) => ({
    description: `Filled **${activities.length}** collection log slots`,
    icon: wikiImage("Collection_log"),
    footer: "Collection Log",
    color: GREEN,
  }),
  many_levels: ({ activities }) => ({
    description: `Reached **${activities.length}** new levels`,
    icon: wikiImage("Stats_icon"),
    footer: "Level Up",
    color: GREEN,
  }),
});

export interface Embed {
  readonly title: string;
  readonly url: string;
  readonly description: string;
  readonly thumbnail: { readonly url: string };
  readonly footer: { readonly text: string };
  readonly color: number;
}

export interface ActivityOwner {
  readonly username: string;
  readonly accountType: AccountType | undefined;
}

export const embedOf = (
  applicationId: string,
  { username, accountType }: ActivityOwner,
  topic: Topic,
  /** Discord shows embeds with the same link as one, so this makes it unique. */
  index: number,
): Embed => {
  const emojis = isPublicBot(applicationId) ? EMOJIS : DEVELOPMENT_EMOJIS;
  const emoji = accountType && emojis[accountType.id];
  const url = linkTo(username, topic);
  const { description, icon, footer, color } = embedContentOf(topic);
  return {
    title: emoji ? `${emoji} ${username}` : username,
    url: index === 0 ? url : `${url}${url.includes("?") ? "&" : "?"}n=${index}`,
    description,
    thumbnail: { url: icon },
    footer: { text: footer },
    color,
  };
};
