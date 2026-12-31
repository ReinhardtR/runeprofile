import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { isStorable } from "@runeprofile/contract/paging";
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

import {
  PlayerActivity,
  activitiesPage,
  activitiesParameters,
  activitiesQuery,
} from "../activities/public-activities.ts";
import { Timestamp } from "../public/documentation.ts";
import { BadRequest, NotFound, withCode } from "../public/errors.ts";

const params = {
  username: Schema.String.check(
    Schema.isMinLength(1),
    Schema.isMaxLength(12),
    isStorable,
  ).annotate({
    description: "The player's RuneScape username",
    examples: ["pgn"],
  }),
};
const tabParams = {
  ...params,
  tab: Schema.String.check(Schema.isMinLength(1)).annotate({
    description:
      "The collection log tab name (e.g. Bosses, Raids, Clues, Minigames, Other)",
    examples: ["Bosses"],
  }),
};
const pageParams = {
  ...tabParams,
  page: Schema.String.check(Schema.isMinLength(1)).annotate({
    description:
      "The collection log page name within a tab (e.g. Abyssal Sire, Barrows Chests)",
    examples: ["Abyssal Sire"],
  }),
};

const error = [withCode(BadRequest), withCode(NotFound)] as const;

const text = (description: string) => Schema.String.annotate({ description });
const number = (description: string) => Schema.Finite.annotate({ description });

export const ClanInfo = Schema.Struct({
  name: Schema.String,
  rank: number("Player's numeric rank within the clan"),
  icon: number("Clan rank icon ID"),
  title: text("Player's clan rank title"),
}).annotate({ identifier: "ClanInfo" });

const Skill = Schema.Struct({
  name: Schema.String,
  xp: number("Total experience points"),
  level: number("Current level (capped at 99)"),
  virtualLevel: number("Virtual level beyond 99 based on XP"),
  xpToNextLevel: number("XP remaining until next level"),
}).annotate({ identifier: "Skill" });

const Quest = Schema.Struct({
  id: Schema.Finite,
  name: Schema.String,
  points: Schema.Finite,
  type: Schema.Literals(["free", "members", "mini"]),
  state: Schema.Literals(["not_started", "in_progress", "finished"]),
}).annotate({ identifier: "Quest" });

const AchievementDiaryArea = Schema.Struct({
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

const CombatAchievementTier = Schema.Struct({
  id: Schema.Finite,
  name: text("Tier name (e.g. Easy, Medium, Hard, Elite, Master, Grandmaster)"),
  completed: number(
    "Number of tasks completed in this tier, excluding exempt tasks",
  ),
  total: number(
    "Total number of tasks in this tier for this account, excluding exempt tasks (Group Ironman tasks that need a bigger team than the group)",
  ),
}).annotate({ identifier: "CombatAchievementTier" });

const points = Schema.NullOr(Schema.Finite).annotate({
  description:
    "Total combat achievement points earned, excluding exempt tasks. Null when the player's plugin hasn't reported their tasks yet.",
});
const tierReached = Schema.NullOr(Schema.String).annotate({
  description:
    "Highest tier name where the points threshold is met, null when none or unknown",
});

const CombatAchievementTask = Schema.Struct({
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

const CollectionLogPage = Schema.Struct({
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

const CollectionLogTab = Schema.Struct({
  name: Schema.String,
  obtained: number(
    "Number of unique items obtained across all pages in this tab",
  ),
  total: number("Total number of unique items across all pages in this tab"),
  pages: Schema.Array(CollectionLogPage),
}).annotate({ identifier: "CollectionLogTab" });

const CollectionLog = Schema.Struct({
  obtained: number("Total number of unique collection log items obtained"),
  total: number("Total number of unique collection log items across all tabs"),
  tabs: Schema.Array(CollectionLogTab),
});

/** How much of the collection log someone has. */
export const CollectionLogCount = Schema.Struct({
  obtained: number("Number of unique collection log items obtained"),
  total: number("Total number of unique collection log items"),
});

const account = {
  username: Schema.String,
  accountType: AccountType,
  clan: Schema.NullOr(ClanInfo),
  groupName: Schema.NullOr(Schema.String).annotate({
    description: "Group Ironman group name, if applicable",
  }),
  combatAchievements: Schema.Array(CombatAchievementTier),
  combatAchievementPoints: points,
  combatAchievementTierReached: tierReached,
  createdAt: Timestamp,
  updatedAt: Timestamp,
};

export const AccountSummary = Schema.Struct({
  ...account,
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
  achievementDiaries: Schema.Array(
    Schema.Struct({
      areaId: Schema.Finite,
      area: Schema.String,
      completed: Schema.Finite,
      total: Schema.Finite,
    }),
  ),
}).annotate({ identifier: "AccountSummary" });
export interface AccountSummary extends Schema.Schema.Type<
  typeof AccountSummary
> {}

export const FullProfile = Schema.Struct({
  ...account,
  skills: Schema.Array(Skill),
  quests: Schema.Array(Quest),
  collectionLog: CollectionLog,
  achievementDiaries: Schema.Array(AchievementDiaryArea),
  personalBests: Schema.Array(PersonalBest),
  personalBestTables: Schema.Array(PersonalBestTable),
  killCounts: Schema.Array(KillCount).annotate({
    description: "Collection log counts that the hiscores don't have",
  }),
}).annotate({ identifier: "FullProfile" });
export interface FullProfile extends Schema.Schema.Type<typeof FullProfile> {}

const Model = HttpApiSchema.StreamUint8Array({
  contentType: ["model/gltf-binary", "model/ply", "application/octet-stream"],
});
const NotModified = HttpApiSchema.Empty(304).annotate({
  description: "Not modified since the given ETag",
});

const modelNote =
  "Most models are GLB (binary glTF), which starts with the bytes `glTF`. Older plugin versions uploaded PLY, which starts with `ply`. Check those first bytes, because older files are served as `application/octet-stream`. The `ETag` changes when the model does.";

const docs = (summary: string, description: string) =>
  OpenApi.annotations({ summary, description });

export class PublicAccountsGroup extends HttpApiGroup.make("accounts")
  .add(
    HttpApiEndpoint.get("summary", "/accounts/:username", {
      params,
      success: AccountSummary,
      error,
    }).annotateMerge(
      docs(
        "Summary",
        "Returns a high-level overview of the account's progress across all tracked categories.",
      ),
    ),
    HttpApiEndpoint.get("skills", "/accounts/:username/skills", {
      params,
      success: Schema.Struct({ data: Schema.Array(Skill) }).annotate({
        identifier: "SkillsResponse",
      }),
      error,
    }).annotateMerge(
      docs("Skills", "Returns the account's skill levels and experience."),
    ),
    HttpApiEndpoint.get("quests", "/accounts/:username/quests", {
      params,
      success: Schema.Struct({ data: Schema.Array(Quest) }).annotate({
        identifier: "QuestsResponse",
      }),
      error,
    }).annotateMerge(
      docs("Quests", "Returns the account's quest completion status."),
    ),
    HttpApiEndpoint.get(
      "achievementDiaries",
      "/accounts/:username/achievement-diaries",
      {
        params,
        success: Schema.Struct({
          data: Schema.Array(AchievementDiaryArea),
        }).annotate({ identifier: "AchievementDiariesResponse" }),
        error,
      },
    ).annotateMerge(
      docs(
        "Achievement diaries",
        "Returns achievement diary completion progress per area and tier.",
      ),
    ),
    HttpApiEndpoint.get(
      "combatAchievements",
      "/accounts/:username/combat-achievements",
      {
        params,
        success: Schema.Struct({
          totalPoints: points,
          tierReached,
          data: Schema.Array(CombatAchievementTier),
        }).annotate({ identifier: "CombatAchievementsResponse" }),
        error,
      },
    ).annotateMerge(
      docs(
        "Combat achievements",
        "Returns combat achievement completion progress per tier.",
      ),
    ),
    HttpApiEndpoint.get(
      "combatAchievementTasks",
      "/accounts/:username/combat-achievements/tasks",
      {
        params,
        success: Schema.Struct({
          totalPoints: number(
            "Total combat achievement points earned, excluding exempt tasks",
          ),
          tierReached: Schema.NullOr(Schema.String).annotate({
            description: "Highest tier name where points threshold is met",
          }),
          data: Schema.Array(CombatAchievementTask),
        }).annotate({ identifier: "CombatAchievementTasksResponse" }),
        error,
      },
    ).annotateMerge(
      docs(
        "Combat achievement tasks",
        "Returns all individual combat achievement tasks with completion status, type, and monster information.",
      ),
    ),
    HttpApiEndpoint.get("collectionLog", "/accounts/:username/collection-log", {
      params,
      success: CollectionLog.annotate({
        identifier: "CollectionLogResponse",
      }),
      error,
    }).annotateMerge(
      docs(
        "Collection log",
        "Returns the full collection log organized by tabs and pages.",
      ),
    ),
    HttpApiEndpoint.get(
      "collectionLogTab",
      "/accounts/:username/collection-log/:tab",
      {
        params: tabParams,
        success: CollectionLogTab.annotate({
          identifier: "CollectionLogTabResponse",
        }),
        error,
      },
    ).annotateMerge(
      docs(
        "Collection log tab",
        "Returns a single collection log tab and its pages.",
      ),
    ),
    HttpApiEndpoint.get(
      "collectionLogPage",
      "/accounts/:username/collection-log/:tab/:page",
      {
        params: pageParams,
        success: CollectionLogPage.annotate({
          identifier: "CollectionLogPageResponse",
        }),
        error,
      },
    ).annotateMerge(
      docs("Collection log page", "Returns a single collection log page."),
    ),
    HttpApiEndpoint.get("personalBests", "/accounts/:username/personal-bests", {
      params,
      success: Schema.Struct({
        data: Schema.Array(PersonalBest),
        tables: Schema.Array(PersonalBestTable).annotate({
          description: "Breakdowns of a page's times, for example by team size",
        }),
      }).annotate({ identifier: "PersonalBestsResponse" }),
      error,
    }).annotateMerge(
      docs(
        "Personal bests",
        "Returns the player's fastest times per collection log page. Only known times are included. Empty when the player's plugin hasn't reported any.",
      ),
    ),
    HttpApiEndpoint.get("killCounts", "/accounts/:username/kill-counts", {
      params,
      success: Schema.Struct({ data: Schema.Array(KillCount) }).annotate({
        identifier: "KillCountsResponse",
      }),
      error,
    }).annotateMerge(
      docs(
        "Kill counts not on the hiscores",
        "Returns the collection log counts that the official hiscores don't have, such as Hunter rumours. Use the hiscores for all others. Empty when the player's plugin hasn't reported any.",
      ),
    ),
    HttpApiEndpoint.get("activities", "/accounts/:username/activities", {
      params,
      query: activitiesQuery,
      success: activitiesPage(PlayerActivity).annotate({
        identifier: "ActivitiesResponse",
      }),
      error,
    })
      .annotateMerge(
        docs(
          "Activity feed",
          "Returns a paginated feed of recent account activities.",
        ),
      )
      .annotateMerge(activitiesParameters),
    HttpApiEndpoint.get("model", "/accounts/:username/model", {
      params,
      success: [Model, NotModified],
      error,
    }).annotateMerge(
      docs(
        "Player model",
        `Returns the 3D model of the player's character as a file. ${modelNote}`,
      ),
    ),
    HttpApiEndpoint.get("petModel", "/accounts/:username/model/pet", {
      params,
      success: [Model, NotModified],
      error,
    }).annotateMerge(
      docs(
        "Pet model",
        `Returns the 3D model of the pet that followed the player when they last updated their model. ${modelNote}`,
      ),
    ),
    HttpApiEndpoint.get("full", "/accounts/:username/full", {
      params,
      success: FullProfile,
      error,
    }).annotateMerge(
      docs(
        "Full profile",
        "Returns the complete account profile including skills, quests, collection log, achievement diaries, combat achievements, personal bests and kill counts in a single response. This is a heavy endpoint — prefer the individual endpoints unless you need all data at once.",
      ),
    ),
  )
  .annotateEndpoints(CachePolicy, {
    cache: "v1-api",
    control: "public, max-age=60",
  })
  .annotateMerge(OpenApi.annotations({ title: "Accounts" })) {}
