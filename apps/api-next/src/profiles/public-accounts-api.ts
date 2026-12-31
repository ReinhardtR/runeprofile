import { Schema } from "effect";
import {
  HttpApiEndpoint,
  HttpApiGroup,
  HttpApiSchema,
  OpenApi,
} from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { isStorable } from "@runeprofile/contract/paging";
import {
  KillCount,
  PersonalBest,
  PersonalBestTable,
} from "@runeprofile/domain/boss-records";

import {
  PlayerActivity,
  activitiesPage,
  activitiesParameters,
  activitiesQuery,
} from "../activities/public-activities.ts";
import { BadRequest, NotFound, withCode } from "../public/errors.ts";
import {
  AccountSummary,
  AchievementDiaryArea,
  CollectionLog,
  CollectionLogPage,
  CollectionLogTab,
  CombatAchievementTask,
  CombatAchievementTier,
  FullProfile,
  Quest,
  Skill,
  number,
  points,
  tierReached,
} from "./public-account-schemas.ts";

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
