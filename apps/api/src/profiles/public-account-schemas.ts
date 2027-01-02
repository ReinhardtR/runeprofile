import { Schema } from "effect";

import { AccountType } from "@runeprofile/domain/account";
import {
  KillCount,
  PersonalBest,
  PersonalBestTable,
} from "@runeprofile/domain/boss-records";
import {
  COMBAT_ACHIEVEMENT_TASK_TYPES,
  COMBAT_ACHIEVEMENT_TIERS,
} from "@runeprofile/runescape/combat-achievements";

import { Timestamp } from "../public/documentation.ts";

const text = (description: string) => Schema.String.annotate({ description });
export const number = (description: string) =>
  Schema.Finite.annotate({ description });

export const ClanInfo = Schema.Struct({
  name: Schema.String,
  rank: number("Player's numeric rank within the clan"),
  icon: number("Clan rank icon ID"),
  title: text("Player's clan rank title"),
}).annotate({ identifier: "ClanInfo" });

export const Skill = Schema.Struct({
  name: Schema.String,
  xp: number("Total experience points"),
  level: number("Current level (capped at 99)"),
  virtualLevel: number("Virtual level beyond 99 based on XP"),
  xpToNextLevel: number("XP remaining until next level"),
}).annotate({ identifier: "Skill" });

export const Quest = Schema.Struct({
  id: Schema.Finite,
  name: Schema.String,
  points: Schema.Finite,
  type: Schema.Literals(["free", "members", "mini"]),
  state: Schema.Literals(["not_started", "in_progress", "finished"]),
}).annotate({ identifier: "Quest" });

export const AchievementDiaryArea = Schema.Struct({
  areaId: Schema.Finite,
  area: Schema.String,
  tiers: Schema.Array(
    Schema.Struct({
      tier: text("Diary tier name (Easy, Medium, Hard, Elite)"),
      completed: number("Number of tasks completed in this tier"),
      total: number("Total number of tasks in this tier"),
    }).annotate({ identifier: "AchievementDiaryTier" }),
  ),
}).annotate({ identifier: "AchievementDiaryArea" });

export const CombatAchievementTier = Schema.Struct({
  id: Schema.Finite,
  name: text("Tier name (e.g. Easy, Medium, Hard, Elite, Master, Grandmaster)"),
  completed: number(
    "Number of tasks completed in this tier, excluding exempt tasks",
  ),
  total: number(
    "Total number of tasks in this tier for this account, excluding exempt tasks (Group Ironman tasks that need a bigger team than the group)",
  ),
}).annotate({ identifier: "CombatAchievementTier" });

export const points = Schema.NullOr(Schema.Finite).annotate({
  description:
    "Total combat achievement points earned, excluding exempt tasks. Null when the player's plugin hasn't reported their tasks yet.",
});
export const tierReached = Schema.NullOr(Schema.String).annotate({
  description:
    "Highest tier name where the points threshold is met, null when none or unknown",
});

export const CombatAchievementTask = Schema.Struct({
  index: number("Unique task index used for varp tracking"),
  tierId: number("Tier ID (1-6)"),
  tierName: Schema.Literals(
    COMBAT_ACHIEVEMENT_TIERS.map(({ name }) => name),
  ).annotate({ description: "Tier name" }),
  name: text("Task name"),
  description: text("Task description"),
  type: Schema.Literals(COMBAT_ACHIEVEMENT_TASK_TYPES).annotate({
    description: "Task type",
  }),
  monster: text("Monster or boss name"),
  completed: Schema.Boolean.annotate({
    description: "Whether the task is completed",
  }),
  exempt: Schema.Boolean.annotate({
    description:
      "Whether the task is disabled for this account (Group Ironman tasks that need a bigger team than the group). Exempt tasks don't count towards points, tier totals or tier thresholds.",
  }),
}).annotate({ identifier: "CombatAchievementTask" });

export const CollectionLogPage = Schema.Struct({
  name: Schema.String,
  obtained: number("Number of unique items obtained on this page"),
  total: number("Total number of unique items on this page"),
  counters: Schema.Array(
    Schema.Struct({
      label: Schema.String.annotate({ examples: ["Zulrah kills"] }),
      type: Schema.Literals(["kc", "pb"]).annotate({
        description: "Kill count (kc) or personal best (pb)",
      }),
      value: Schema.NullOr(Schema.Finite).annotate({
        description:
          "The count, or the time in seconds. Null when the player's plugin hasn't reported it. Kill counts can lag behind the hiscores.",
      }),
    }).annotate({ identifier: "CollectionLogCounter" }),
  ).annotate({
    description:
      "The kill counts and personal bests the in-game page shows. More times are in the personal bests endpoint.",
  }),
  items: Schema.Array(
    Schema.Struct({
      id: number("Internal item ID"),
      name: Schema.String,
      quantity: number("Number of this item obtained"),
    }).annotate({ identifier: "CollectionLogItem" }),
  ),
}).annotate({ identifier: "CollectionLogPage" });

export const CollectionLogTab = Schema.Struct({
  name: Schema.String,
  obtained: number(
    "Number of unique items obtained across all pages in this tab",
  ),
  total: number("Total number of unique items across all pages in this tab"),
  pages: Schema.Array(CollectionLogPage),
}).annotate({ identifier: "CollectionLogTab" });

export const CollectionLog = Schema.Struct({
  obtained: number("Total number of unique collection log items obtained"),
  total: number("Total number of unique collection log items across all tabs"),
  tabs: Schema.Array(CollectionLogTab),
});

export const CollectionLogCount = Schema.Struct({
  obtained: number("Number of unique collection log items obtained"),
  total: number("Total number of unique collection log items"),
});

const who = {
  username: Schema.String,
  accountType: AccountType,
  clan: Schema.NullOr(ClanInfo),
  groupName: Schema.NullOr(Schema.String).annotate({
    description: "Group Ironman group name, if applicable",
  }),
};
const combatAchievements = {
  combatAchievements: Schema.Array(CombatAchievementTier),
  combatAchievementPoints: points,
  combatAchievementTierReached: tierReached,
};
const times = {
  createdAt: Timestamp,
  updatedAt: Timestamp,
};

/** Generated code can go by the order of the fields, so that stays the same. */
export const AccountSummary = Schema.Struct({
  ...who,
  skills: Schema.Struct({
    totalLevel: number("Sum of all skill levels"),
    totalXp: number("Sum of all skill XP"),
  }),
  quests: Schema.Struct({
    completed: Schema.Finite,
    started: Schema.Finite,
    notStarted: Schema.Finite,
    total: Schema.Finite,
    totalPoints: number("Maximum quest points available"),
    earnedPoints: number("Quest points earned by the player"),
  }),
  collectionLog: CollectionLogCount,
  ...combatAchievements,
  achievementDiaries: Schema.Array(
    Schema.Struct({
      areaId: Schema.Finite,
      area: Schema.String,
      completed: Schema.Finite,
      total: Schema.Finite,
    }),
  ),
  ...times,
}).annotate({ identifier: "AccountSummary" });
export interface AccountSummary extends Schema.Schema.Type<
  typeof AccountSummary
> {}

export const FullProfile = Schema.Struct({
  ...who,
  skills: Schema.Array(Skill),
  quests: Schema.Array(Quest),
  collectionLog: Schema.Struct({
    ...CollectionLog.fields,
    total: CollectionLogCount.fields.total,
  }),
  ...combatAchievements,
  achievementDiaries: Schema.Array(AchievementDiaryArea),
  personalBests: Schema.Array(PersonalBest),
  personalBestTables: Schema.Array(PersonalBestTable),
  killCounts: Schema.Array(KillCount).annotate({
    description: "Collection log counts that the hiscores don't have",
  }),
  ...times,
}).annotate({ identifier: "FullProfile" });
export interface FullProfile extends Schema.Schema.Type<typeof FullProfile> {}
