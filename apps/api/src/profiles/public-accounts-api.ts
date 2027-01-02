import { Context, Schema } from "effect";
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
  activitiesDetails,
  activitiesPage,
  activitiesQuery,
} from "../activities/public-activities.ts";
import { details } from "../public/documentation.ts";
import { lookupErrors } from "../public/errors.ts";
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

const error = lookupErrors("Account not found");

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

const modelDocs = (summary: string, description: string) =>
  docs(summary, `${description} ${modelNote}`).pipe(
    Context.merge(details({ answer: "The 3D model file" })),
  );

export class PublicAccountsGroup extends HttpApiGroup.make("accounts")
  .add(
    HttpApiEndpoint.get("summary", "/accounts/:username", {
      params,
      success: AccountSummary.annotate({ description: "Account summary" }),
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
        description: "Account skills",
      }),
      error,
    }).annotateMerge(
      docs("Skills", "Returns the account's skill levels and experience."),
    ),
    HttpApiEndpoint.get("quests", "/accounts/:username/quests", {
      params,
      success: Schema.Struct({ data: Schema.Array(Quest) }).annotate({
        identifier: "QuestsResponse",
        description: "Account quests",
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
        }).annotate({
          identifier: "AchievementDiariesResponse",
          description: "Account achievement diaries",
        }),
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
        }).annotate({
          identifier: "CombatAchievementsResponse",
          description: "Account combat achievements",
        }),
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
        }).annotate({
          identifier: "CombatAchievementTasksResponse",
          description: "Account combat achievement tasks",
        }),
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
        description: "Collection log data",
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
          description: "Collection log tab data",
        }),
        error: lookupErrors("Account or tab not found"),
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
          description: "Collection log page data",
        }),
        error: lookupErrors("Account, tab, or page not found"),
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
      }).annotate({
        identifier: "PersonalBestsResponse",
        description: "Account personal bests",
      }),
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
        description: "Account kill counts",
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
        description: "Activity feed",
      }),
      error,
    })
      .annotateMerge(
        docs(
          "Activity feed",
          "Returns a paginated feed of recent account activities.",
        ),
      )
      .annotateMerge(activitiesDetails),
    HttpApiEndpoint.get("model", "/accounts/:username/model", {
      params,
      success: [Model, NotModified],
      error: lookupErrors("Player has no model"),
    }).annotateMerge(
      modelDocs(
        "Player model",
        "Returns the 3D model of the player's character as a file.",
      ),
    ),
    HttpApiEndpoint.get("petModel", "/accounts/:username/model/pet", {
      params,
      success: [Model, NotModified],
      error: lookupErrors("Player has no pet model"),
    }).annotateMerge(
      modelDocs(
        "Pet model",
        "Returns the 3D model of the pet that followed the player when they last updated their model.",
      ),
    ),
    HttpApiEndpoint.get("full", "/accounts/:username/full", {
      params,
      success: FullProfile.annotate({ description: "Full account profile" }),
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
