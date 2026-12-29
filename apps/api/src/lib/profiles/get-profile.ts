import { SQL, and, desc, eq, gt, ne, not } from "drizzle-orm";

import { Database, accounts, lower } from "@runeprofile/db";
import {
  ACHIEVEMENT_DIARIES,
  ACHIEVEMENT_DIARY_TIER_NAMES,
  AccountTypes,
  ActivityEvent,
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  COMBAT_ACHIEVEMENT_TIERS,
  QUESTS,
  SKILLS,
  calculateCombatAchievementPoints,
  decodeCombatAchievements,
  deriveCombatAchievementTierCounts,
  getCombatAchievementTierReached,
  getCombatAchievementTierTaskCount,
  toCombatAchievementAccount,
} from "@runeprofile/runescape";

import { getDropItemName } from "~/lib/activity-log/drop-item-name";
import {
  resolveNonHiscoreKillCounts,
  resolvePersonalBestTables,
  resolvePersonalBests,
} from "~/lib/boss-records/boss-records";
import { RuneProfileAccountNotFoundError } from "~/lib/errors";
import { MIN_HOLDER_IDLE_DAYS } from "~/lib/profiles/name-ownership";
import { listDiaryTiers } from "~/lib/profiles/player-diaries";
import { itemColumns, listItems } from "~/lib/profiles/player-items";
import { listQuests } from "~/lib/profiles/player-quests";
import { listSkills } from "~/lib/profiles/player-skills";
import { getPerks, supportColumns } from "~/lib/supporters/supporters";

export type Profile = Awaited<ReturnType<typeof getProfile>>;

export function getProfileByUsername(db: Database, username: string) {
  return getProfile(db, eq(lower(accounts.username), username.toLowerCase()));
}

export function getProfileById(db: Database, id: string) {
  return getProfile(db, eq(accounts.id, id));
}

async function getProfile(db: Database, condition: SQL) {
  const profile = await db.query.accounts.findFirst({
    where: condition,
    with: {
      playerDiaries: { columns: { tiers: true, counts: true } },
      combatAchievementTiers: {
        columns: {
          id: true,
          completedCount: true,
        },
      },
      combatAchievementVarps: {
        columns: {
          varps: true,
        },
      },
      bossRecords: {
        columns: {
          killCounts: true,
          personalBests: true,
        },
      },
      playerItems: { columns: itemColumns },
      playerQuests: { columns: { started: true, finished: true } },
      playerSkills: { columns: { xp: true } },
      supporter: { columns: supportColumns },
    },
  });

  if (!profile) {
    throw RuneProfileAccountNotFoundError;
  }

  const [recentItems, recentActivities, newerClaim] = await Promise.all([
    db.query.activities.findMany({
      where: (table) =>
        and(
          eq(table.accountId, profile.id),
          eq(table.type, "new_item_obtained"),
        ),
      orderBy: (table) => [desc(table.createdAt), desc(table.id)],
      limit: 12,
      columns: {
        type: true,
        data: true,
        createdAt: true,
      },
    }),
    db.query.activities.findMany({
      where: (table) =>
        and(
          eq(table.accountId, profile.id),
          not(eq(table.type, "new_item_obtained")),
        ),
      orderBy: (table) => [desc(table.createdAt), desc(table.type)],
      limit: 12,
      columns: {
        type: true,
        data: true,
        createdAt: true,
      },
    }),
    // Only a claim made after this profile's last sync puts its name in doubt,
    // and a profile that synced within a day is taken to be current.
    Date.now() - new Date(profile.updatedAt).getTime() <
    MIN_HOLDER_IDLE_DAYS * 86400000
      ? undefined
      : db.query.accounts.findFirst({
          where: and(
            eq(lower(accounts.pendingUsername), profile.username.toLowerCase()),
            ne(accounts.id, profile.id),
            gt(accounts.updatedAt, profile.updatedAt),
          ),
          columns: { username: true },
        }),
  ]);

  const accountType =
    AccountTypes.find((type) => type.id === profile.accountType) ||
    AccountTypes[0];

  const skills = listSkills(profile.playerSkills).map((profileSkill) => {
    const skillName = SKILLS.find(
      (skillName) => skillName === profileSkill.name,
    );
    return {
      name: skillName || "Unknown",
      xp: profileSkill.xp,
    };
  });

  const achievementDiaryTiers = listDiaryTiers(profile.playerDiaries).map(
    (profileTier) => {
      const area = ACHIEVEMENT_DIARIES.find(
        (tier) => profileTier.areaId === tier.id,
      );
      return {
        areaId: profileTier.areaId,
        area: area?.name || "Unknown",
        tierIndex: profileTier.tier,
        tierName: ACHIEVEMENT_DIARY_TIER_NAMES[profileTier.tier] || "Unknown",
        completedCount: profileTier.completedCount,
        tasksCount: area?.tiers[profileTier.tier] || 0,
      };
    },
  );

  // Combat achievement tiers: derive from varps if available, otherwise use legacy table
  const varpData = profile.combatAchievementVarps?.varps ?? null;
  let totalCombatAchievementPoints: number | null = null;
  let combatAchievementTierReached: number | null = null;

  let combatAchievementTiers: Array<{
    id: number;
    name: string;
    completedCount: number;
    tasksCount: number;
  }>;

  const caAccount = toCombatAchievementAccount(profile);

  if (varpData) {
    const completedIndices = decodeCombatAchievements(varpData);
    totalCombatAchievementPoints = calculateCombatAchievementPoints(
      completedIndices,
      caAccount,
    );
    combatAchievementTierReached = getCombatAchievementTierReached(
      totalCombatAchievementPoints,
      caAccount,
    );
    const derivedCounts = deriveCombatAchievementTierCounts(
      completedIndices,
      caAccount,
    );
    combatAchievementTiers = derivedCounts.map((derived) => {
      const tier = COMBAT_ACHIEVEMENT_TIERS.find((t) => t.id === derived.id);
      return {
        id: derived.id,
        name: tier?.name || "Unknown",
        completedCount: derived.completedCount,
        tasksCount:
          getCombatAchievementTierTaskCount(derived.id, caAccount) ?? 0,
      };
    });
  } else {
    combatAchievementTiers = profile.combatAchievementTiers.map(
      (profileTier) => {
        const tier = COMBAT_ACHIEVEMENT_TIERS.find(
          (tier) => tier.id === profileTier.id,
        );
        return {
          id: profileTier.id,
          name: tier?.name || "Unknown",
          completedCount: profileTier.completedCount,
          tasksCount:
            getCombatAchievementTierTaskCount(profileTier.id, caAccount) ?? 0,
        };
      },
    );
  }

  const quests = listQuests(profile.playerQuests).map((profileQuest) => {
    const quest = QUESTS.find((quest) => quest.id === profileQuest.id);
    return {
      id: profileQuest.id,
      name: quest?.name || "Unknown",
      state: profileQuest.state,
      type: quest?.type ?? -1,
      points: quest?.points ?? 0,
    };
  });

  const storedItems = await listItems(db, profile.id, profile.playerItems);
  const items = storedItems.map((profileItem) => {
    const itemName = COLLECTION_LOG_ITEMS[profileItem.id];
    return {
      id: profileItem.id,
      name: itemName || "Unknown",
      quantity: profileItem.quantity,
      createdAt: profileItem.createdAt,
    };
  });

  const isClanFilled =
    !!profile.clanName &&
    profile.clanRank !== null &&
    profile.clanIcon !== null &&
    !!profile.clanTitle;

  const clan = isClanFilled
    ? {
        name: profile.clanName!,
        rank: profile.clanRank!,
        icon: profile.clanIcon!,
        title: profile.clanTitle!,
      }
    : null;

  return {
    username: profile.username,
    nameContested: !!newerClaim,
    accountType,
    clan,
    groupName: profile.groupName,
    gimGroupSize: profile.gimGroupSize,
    defaultClogPage: profile.defaultClogPage,
    perks: getPerks(profile.supporter),

    recentItems: recentItems as Array<
      Extract<
        ActivityEvent,
        { type: typeof ActivityEventType.NEW_ITEM_OBTAINED }
      > & { createdAt: string }
    >,
    recentActivities: recentActivities.map((activity) => ({
      ...activity,
      itemName: getDropItemName(activity as ActivityEvent),
    })) as Array<
      Exclude<
        ActivityEvent,
        { type: typeof ActivityEventType.NEW_ITEM_OBTAINED }
      > & { createdAt: string; itemName?: string }
    >,

    skills,
    quests,
    items,
    nonHiscoreKillCounts: resolveNonHiscoreKillCounts(profile.bossRecords),
    personalBests: resolvePersonalBests(profile.bossRecords),
    personalBestTables: resolvePersonalBestTables(profile.bossRecords),
    achievementDiaryTiers,
    combatAchievementTiers,
    combatAchievementVarps: varpData,
    totalCombatAchievementPoints,
    combatAchievementTierReached,

    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}
