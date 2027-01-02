import { Number } from "effect";

import {
  nonHiscoreKillCountsOf,
  personalBestTablesOf,
  personalBestsOf,
} from "@runeprofile/domain/boss-records";
import { combatAchievementsOf } from "@runeprofile/domain/combat-achievements";
import {
  diaryTiersOf,
  questsOf,
  skillsOf,
} from "@runeprofile/domain/player-state";
import {
  ACHIEVEMENT_DIARIES,
  ACHIEVEMENT_DIARY_TIER_NAMES,
} from "@runeprofile/runescape/achievement-diaries";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";
import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TIERS,
  decodeCombatAchievements,
  getCombatAchievementTierTaskCount,
  isCombatAchievementTaskExempt,
} from "@runeprofile/runescape/combat-achievements";
import { QUESTS, QuestState } from "@runeprofile/runescape/quests";
import { SKILLS } from "@runeprofile/runescape/skills";
import {
  getLevelFromXP,
  getVirtualLevelFromXP,
  getXPUntilNextLevel,
} from "@runeprofile/runescape/xp";

import { publicLogOf } from "./collection-log.ts";
import { combatAccountOf } from "./profile.ts";
import type { PlayerRow } from "./profiles-sql.ts";
import type { AccountSummary, FullProfile } from "./public-account-schemas.ts";

/** What players saved, as the public API gives it: with all they don't have. */

type CombatRow = Pick<
  PlayerRow,
  "accountType" | "gimGroupSize" | "combatAchievements"
>;

export const allSkillsOf = (saved: PlayerRow["xp"]) => {
  const known = new Map(skillsOf(saved).map(({ name, xp }) => [name, xp]));
  return SKILLS.map((name) => {
    const xp = known.get(name) ?? 0;
    return {
      name,
      xp,
      level: getLevelFromXP(xp),
      virtualLevel: getVirtualLevelFromXP(xp),
      xpToNextLevel: getXPUntilNextLevel(xp),
    };
  });
};

const QUEST_TYPES = ["free", "members", "mini"] as const;
const QUEST_STATES = ["not_started", "in_progress", "finished"] as const;

export const allQuestsOf = (saved: PlayerRow["quests"]) => {
  const states = new Map(questsOf(saved).map(({ id, state }) => [id, state]));
  return QUESTS.map(({ id, name, points, type }) => ({
    id,
    name,
    points,
    type: QUEST_TYPES[type],
    state: QUEST_STATES[states.get(id) ?? QuestState.NOT_STARTED],
  }));
};

export const allDiariesOf = (saved: PlayerRow["diaries"]) => {
  const known = diaryTiersOf(saved);
  return ACHIEVEMENT_DIARIES.map((area) => ({
    areaId: area.id,
    area: area.name,
    tiers: area.tiers.map((total, tier) => ({
      tier: ACHIEVEMENT_DIARY_TIER_NAMES[tier] ?? "Unknown",
      completed:
        known.find((one) => one.areaId === area.id && one.tier === tier)
          ?.completedCount ?? 0,
      total,
    })),
  }));
};

const tierNameOf = (id: number | null) =>
  COMBAT_ACHIEVEMENT_TIERS.find((tier) => tier.id === id)?.name ?? null;

export const combatTiersOf = (row: CombatRow) => {
  const account = combatAccountOf(row);
  const { tiers, points, tierReached } = combatAchievementsOf(
    row.combatAchievements,
    account,
  );
  return {
    totalPoints: points,
    tierReached: tierNameOf(tierReached),
    data: COMBAT_ACHIEVEMENT_TIERS.map(({ id, name }) => ({
      id,
      name,
      completed: tiers.find((tier) => tier.id === id)?.completedCount ?? 0,
      total: getCombatAchievementTierTaskCount(id, account) ?? 0,
    })),
  };
};

export const combatTasksOf = (row: CombatRow) => {
  const account = combatAccountOf(row);
  const { totalPoints, tierReached } = combatTiersOf(row);
  const { varps } = row.combatAchievements;
  const completed = new Set(varps && decodeCombatAchievements(varps));
  return {
    totalPoints: totalPoints ?? 0,
    tierReached,
    data: COMBAT_ACHIEVEMENT_TASKS.flatMap((task) => {
      const { index, tierId, name, description, type, monster } = task;
      const tierName = tierNameOf(tierId);
      return tierName === null
        ? []
        : [
            {
              index,
              tierId,
              tierName,
              name,
              description,
              type,
              monster,
              completed: completed.has(index),
              exempt: isCombatAchievementTaskExempt(task, account),
            },
          ];
    }),
  };
};

const accountOf = (row: PlayerRow) => {
  const { data, totalPoints, tierReached } = combatTiersOf(row);
  return {
    username: row.username,
    accountType: row.accountType,
    clan: row.clan,
    groupName: row.groupName,
    combatAchievements: data,
    combatAchievementPoints: totalPoints,
    combatAchievementTierReached: tierReached,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

const sumOf = <A>(all: ReadonlyArray<A>, by: (one: A) => number) =>
  Number.sumAll(all.map(by));

export const summaryOf = (row: PlayerRow): AccountSummary => {
  const skills = skillsOf(row.xp);
  const quests = allQuestsOf(row.quests);
  const inState = (state: (typeof QUEST_STATES)[number]) =>
    quests.filter((quest) => quest.state === state);
  const finished = inState("finished");
  const inLog = new Set(row.items.ids);
  return {
    ...accountOf(row),
    skills: {
      totalLevel: sumOf(skills, ({ xp }) => getLevelFromXP(xp)),
      totalXp: sumOf(skills, ({ xp }) => xp),
    },
    quests: {
      completed: finished.length,
      started: inState("in_progress").length,
      notStarted: inState("not_started").length,
      total: quests.length,
      totalPoints: sumOf(quests, ({ points }) => points),
      earnedPoints: sumOf(finished, ({ points }) => points),
    },
    collectionLog: {
      obtained: COLLECTION_LOG_ITEM_IDS.filter((id) => inLog.has(id)).length,
      total: COLLECTION_LOG_ITEM_IDS.length,
    },
    achievementDiaries: allDiariesOf(row.diaries).map(
      ({ areaId, area, tiers }) => ({
        areaId,
        area,
        completed: sumOf(tiers, ({ completed }) => completed),
        total: sumOf(tiers, ({ total }) => total),
      }),
    ),
  };
};

export const fullProfileOf = (row: PlayerRow): FullProfile => ({
  ...accountOf(row),
  skills: allSkillsOf(row.xp),
  quests: allQuestsOf(row.quests),
  collectionLog: publicLogOf(row).all(),
  achievementDiaries: allDiariesOf(row.diaries),
  personalBests: personalBestsOf(row.records),
  personalBestTables: personalBestTablesOf(row.records),
  killCounts: nonHiscoreKillCountsOf(row.records),
});
