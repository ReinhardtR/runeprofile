import { Embed } from "discord-hono";

import {
  AccountType,
  AchievementDiaryTierCompletedEvent,
  ActivityEvent,
  CombatAchievementTaskCompletedEvent,
  CombatAchievementTierCompletedEvent,
  CombatAchievementTierReachedEvent,
  KcMilestoneEvent,
  LevelUpEvent,
  MaxedEvent,
  NewItemObtainedEvent,
  PetObtainedEvent,
  QuestCompletedEvent,
  ValuableDropEvent,
  XpMilestoneEvent,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";

import {
  buildActivityUrl,
  buildPlayerTitle,
  getAchievementDiaryIconUrl,
  getBossIconUrl,
  getCombatAchievementIconUrl,
  getItemIconUrl,
  getItemName,
  getMaxCapeIconUrl,
  getQuestIconUrl,
  getSkillIconUrl,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/internal/discord/helpers";

export function createActivityEmbed(params: {
  discordApplicationId: string;
  activity: ActivityEvent;
  rsn: string;
  accountType?: AccountType;
  /**
   * Position of this embed within its message. Discord collapses embeds that
   * share a `url` into one, so embeds after the first get a uniquifying query
   * param appended.
   */
  index?: number;
}): Embed {
  const { discordApplicationId, activity, rsn, accountType, index } = params;
  let url = buildActivityUrl({ rsn, activity });
  if (index) {
    url += `${url.includes("?") ? "&" : "?"}n=${index}`;
  }
  const common = { discordApplicationId, rsn, accountType, url };

  switch (activity.type) {
    case "new_item_obtained":
      return createNewItemObtainedEmbed({ ...common, event: activity });
    case "pet_obtained":
      return createPetObtainedEmbed({ ...common, event: activity });
    case "valuable_drop":
      return createValuableDropEmbed({ ...common, event: activity });
    case "level_up":
      return createLevelUpEmbed({ ...common, event: activity });
    case "xp_milestone":
      return createXpMilestoneEmbed({ ...common, event: activity });
    case "kc_milestone":
      return createKcMilestoneEmbed({ ...common, event: activity });
    case "quest_completed":
      return createQuestCompletedEmbed({ ...common, event: activity });
    case "achievement_diary_tier_completed":
      return createAchievementDiaryEmbed({ ...common, event: activity });
    case "combat_achievement_tier_completed":
      return createCombatAchievementEmbed({ ...common, event: activity });
    case "combat_achievement_tier_reached":
      return createCombatAchievementEmbed({ ...common, event: activity });
    case "combat_achievement_task_completed":
      return createCombatAchievementTaskEmbed({ ...common, event: activity });
    case "maxed":
      return createMaxedEmbed({ ...common, event: activity });
  }
}

type EmbedParams<T> = {
  discordApplicationId: string;
  event: T;
  rsn: string;
  accountType?: AccountType;
  url: string;
};

function createNewItemObtainedEmbed(
  params: EmbedParams<NewItemObtainedEvent>,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const itemName = getItemName(event.data.itemId);

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(`**${itemName}**`)
    .thumbnail({ url: getItemIconUrl(event.data.itemId) })
    .footer({ text: "Collection Log" })
    .color(0x00ff00); // Green
}

function createPetObtainedEmbed(params: EmbedParams<PetObtainedEvent>): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const { itemId, count } = event.data;
  const itemName = getItemName(itemId);

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(
      count > 1 ? `**${itemName}** (duplicate, x${count})` : `**${itemName}**`,
    )
    .thumbnail({ url: getItemIconUrl(itemId) })
    .footer({ text: "Pet" })
    .color(0x4ade80); // Light green
}

function createValuableDropEmbed(
  params: EmbedParams<ValuableDropEvent>,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const { itemId, value } = event.data;

  const color =
    value >= 10_000_000
      ? 0xff006e // Neon pink for 10m+
      : 0xffd700; // Gold for 1m+

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(
      `**${getItemName(itemId)}** (${numberWithDelimiter(value)} gp)`,
    )
    .thumbnail({ url: getItemIconUrl(itemId) })
    .footer({ text: "Valuable Drop" })
    .color(color);
}

function createLevelUpEmbed(params: EmbedParams<LevelUpEvent>): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const { name, level } = event.data;

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(`Reached level **${level}** in **${name}**`)
    .thumbnail({ url: getSkillIconUrl(name) })
    .footer({ text: "Level Up" })
    .color(0x00ff00); // Green
}

function createXpMilestoneEmbed(params: EmbedParams<XpMilestoneEvent>): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const { name, xp } = event.data;

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(`Reached **${numberWithAbbreviation(xp)} XP** in **${name}**`)
    .thumbnail({ url: getSkillIconUrl(name) })
    .footer({ text: "XP Milestone" })
    .color(0x3498db); // Blue
}

function createKcMilestoneEmbed(params: EmbedParams<KcMilestoneEvent>): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const { boss, kc } = event.data;
  const name = getKcBossName(boss);

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(
      kc === 1
        ? `Got their **first KC** at **${name}**`
        : `Reached **${numberWithDelimiter(kc)} KC** at **${name}**`,
    )
    .thumbnail({ url: getBossIconUrl(boss) })
    .footer({ text: "KC Milestone" })
    .color(0x2dd4bf); // Teal
}

function createQuestCompletedEmbed(
  params: EmbedParams<QuestCompletedEvent>,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const quest = getQuestById(event.data.questId);

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(`Completed **${quest?.name ?? "Unknown Quest"}**`)
    .thumbnail({ url: getQuestIconUrl() })
    .footer({ text: "Quest" })
    .color(0x00ced1); // Dark cyan
}

function createAchievementDiaryEmbed(
  params: EmbedParams<AchievementDiaryTierCompletedEvent>,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const areaName = getAchievementDiaryAreaName(event.data.areaId) ?? "Unknown";
  const tierName = getAchievementDiaryTierName(event.data.tier) ?? "Unknown";

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(`Completed the **${tierName}** diary in **${areaName}**`)
    .thumbnail({ url: getAchievementDiaryIconUrl() })
    .footer({ text: "Achievement Diary" })
    .color(0xf59e0b); // Amber
}

function createCombatAchievementEmbed(
  params: EmbedParams<
    CombatAchievementTierCompletedEvent | CombatAchievementTierReachedEvent
  >,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const tierName = getCombatAchievementTierName(event.data.tierId) ?? "Unknown";
  const isReached = event.type === "combat_achievement_tier_reached";

  let description = isReached
    ? `Reached the **${tierName}** Combat Achievement Tier`
    : `Completed all **${tierName}** Combat Achievements`;

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(description)
    .thumbnail({ url: getCombatAchievementIconUrl(tierName) })
    .footer({ text: "Combat Achievement Tier" })
    .color(0xef4444); // Red
}

function createCombatAchievementTaskEmbed(
  params: EmbedParams<CombatAchievementTaskCompletedEvent>,
): Embed {
  const { discordApplicationId, event, rsn, accountType, url } = params;
  const task = getCombatAchievementTaskByIndex(event.data.taskIndex);
  // The tier is conveyed by the thumbnail icon, so it stays out of the text.
  const tierName = task
    ? (getCombatAchievementTierName(task.tierId) ?? "Unknown")
    : "Unknown";

  const description = [
    `**${task?.name ?? "Unknown Task"}**`,
    ...(task ? [`*${task.description}*`] : []),
  ].join("\n");

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description(description)
    .thumbnail({ url: getCombatAchievementIconUrl(tierName) })
    .footer({ text: "Combat Achievement Task" })
    .color(0xef4444); // Red
}

function createMaxedEmbed(params: EmbedParams<MaxedEvent>): Embed {
  const { discordApplicationId, rsn, accountType, url } = params;

  return new Embed()
    .title(buildPlayerTitle({ discordApplicationId, rsn, accountType }))
    .url(url)
    .description("Has **Maxed** all skills! 🎉")
    .thumbnail({ url: getMaxCapeIconUrl() })
    .footer({ text: "Maxed" })
    .color(0xffd700); // Gold
}
