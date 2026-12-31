import type { Profile } from "@runeprofile/contract/site/profiles";
import { Activity } from "@runeprofile/domain/activity";
import { dropNameField } from "@runeprofile/domain/activity-names";
import {
  nonHiscoreKillCountsOf,
  personalBestTablesOf,
  personalBestsOf,
} from "@runeprofile/domain/boss-records";
import { combatAchievementsOf } from "@runeprofile/domain/combat-achievements";
import { itemNameOf } from "@runeprofile/domain/item-names";
import {
  diaryTiersOf,
  itemsOf,
  questsOf,
  skillsOf,
} from "@runeprofile/domain/player-state";
import {
  ACHIEVEMENT_DIARY_TIER_NAMES,
  getAchievementDiaryById,
} from "@runeprofile/runescape/achievement-diaries";
import {
  type CombatAchievementAccount,
  getCombatAchievementTierName,
  getCombatAchievementTierTaskCount,
} from "@runeprofile/runescape/combat-achievements";
import { getQuestById } from "@runeprofile/runescape/quests";

import type { PlayerRow, ProfileRow } from "./profiles-sql.ts";

const UNKNOWN = "Unknown";

/** Who a player is for the combat achievements: some tasks don't count. */
export const combatAccountOf = ({
  accountType,
  gimGroupSize,
}: Pick<
  PlayerRow,
  "accountType" | "gimGroupSize"
>): CombatAchievementAccount => ({
  accountTypeId: accountType.id,
  gimGroupSize,
});

const isNewItem = Activity.guards.new_item_obtained;

/** All that the page of a player on the website shows. */
export const profileOf = (row: ProfileRow): Profile => {
  const account = combatAccountOf(row);
  const combat = combatAchievementsOf(row.combatAchievements, account);
  return {
    username: row.username,
    nameContested: row.nameContested,
    accountType: row.accountType,
    clan: row.clan,
    groupName: row.groupName,
    gimGroupSize: row.gimGroupSize,
    defaultClogPage: row.defaultClogPage,
    perks: row.perks,
    recentItems: row.recentItems.flatMap(({ createdAt, activity }) =>
      activity && isNewItem(activity) ? [{ ...activity, createdAt }] : [],
    ),
    recentActivities: row.recentActivities.flatMap(({ createdAt, activity }) =>
      activity ? [{ ...activity, createdAt, ...dropNameField(activity) }] : [],
    ),
    skills: skillsOf(row.xp),
    quests: questsOf(row.quests).map(({ id, state }) => {
      const quest = getQuestById(id);
      return {
        id,
        name: quest?.name ?? UNKNOWN,
        state,
        type: quest?.type ?? -1,
        points: quest?.points ?? 0,
      };
    }),
    items: itemsOf(row.items).map((item) => ({
      ...item,
      name: itemNameOf(item.id) ?? UNKNOWN,
    })),
    nonHiscoreKillCounts: nonHiscoreKillCountsOf(row.records),
    personalBests: personalBestsOf(row.records),
    personalBestTables: personalBestTablesOf(row.records),
    achievementDiaryTiers: diaryTiersOf(row.diaries).map(
      ({ areaId, tier, completedCount }) => {
        const area = getAchievementDiaryById(areaId);
        return {
          areaId,
          area: area?.name ?? UNKNOWN,
          tierIndex: tier,
          tierName: ACHIEVEMENT_DIARY_TIER_NAMES[tier] ?? UNKNOWN,
          completedCount,
          tasksCount: area?.tiers[tier] ?? 0,
        };
      },
    ),
    combatAchievementTiers: combat.tiers.map(({ id, completedCount }) => ({
      id,
      name: getCombatAchievementTierName(id) ?? UNKNOWN,
      completedCount,
      tasksCount: getCombatAchievementTierTaskCount(id, account) ?? 0,
    })),
    combatAchievementVarps: row.combatAchievements.varps,
    totalCombatAchievementPoints: combat.points,
    combatAchievementTierReached: combat.tierReached,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};
