import { Effect } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import {
  nonHiscoreKillCountsOf,
  personalBestTablesOf,
  personalBestsOf,
} from "@runeprofile/domain/boss-records";
import { COLLECTION_LOG_TABS } from "@runeprofile/runescape/collection-log";

import { Activities } from "../activities/activities.ts";
import {
  orFeedFailure,
  toPlayerActivities,
} from "../activities/public-activities.ts";
import { Models } from "../models/models.ts";
import { notFound } from "../public/errors.ts";
import { PublicApi } from "../public/public-api.ts";
import { findNamed, readLog } from "./collection-log.ts";
import { Profiles } from "./profiles.ts";
import {
  allDiariesOf,
  allQuestsOf,
  allSkillsOf,
  combatTasksOf,
  combatTiersOf,
  fullProfileOf,
  summaryOf,
} from "./public-account.ts";

const orNoAccount = Effect.mapError(notFound("Account"));

const findTab = (name: string) =>
  Effect.fromOption(findNamed(COLLECTION_LOG_TABS, name), notFound("Tab"));

export const PublicAccountsHttp = HttpApiBuilder.group(
  PublicApi,
  "accounts",
  Effect.fnUntraced(function* (handlers) {
    const profiles = yield* Profiles;
    const activities = yield* Activities;
    const models = yield* Models;

    return handlers.handleAll({
      summary: ({ params: { username } }) =>
        profiles.player(username).pipe(orNoAccount, Effect.map(summaryOf)),

      skills: Effect.fnUntraced(function* ({ params: { username } }) {
        const { xp } = yield* orNoAccount(profiles.skills(username));
        return { data: allSkillsOf(xp) };
      }),

      quests: Effect.fnUntraced(function* ({ params: { username } }) {
        const { quests } = yield* orNoAccount(profiles.quests(username));
        return { data: allQuestsOf(quests) };
      }),

      achievementDiaries: Effect.fnUntraced(function* ({
        params: { username },
      }) {
        const { diaries } = yield* orNoAccount(profiles.diaries(username));
        return { data: allDiariesOf(diaries) };
      }),

      combatAchievements: ({ params: { username } }) =>
        profiles
          .combatAchievements(username)
          .pipe(orNoAccount, Effect.map(combatTiersOf)),

      combatAchievementTasks: ({ params: { username } }) =>
        profiles
          .combatAchievements(username)
          .pipe(orNoAccount, Effect.map(combatTasksOf)),

      collectionLog: Effect.fnUntraced(function* ({ params: { username } }) {
        const log = yield* orNoAccount(profiles.collectionLog(username));
        return readLog(log).all();
      }),

      collectionLogTab: Effect.fnUntraced(function* ({
        params: { username, tab: name },
      }) {
        const tab = yield* findTab(name);
        const log = yield* orNoAccount(profiles.collectionLog(username));
        return readLog(log).tab(tab);
      }),

      collectionLogPage: Effect.fnUntraced(function* ({ params }) {
        const tab = yield* findTab(params.tab);
        const page = yield* Effect.fromOption(
          findNamed(tab.pages, params.page),
          notFound("Page"),
        );
        const log = yield* orNoAccount(profiles.collectionLog(params.username));
        return readLog(log).page(page);
      }),

      personalBests: Effect.fnUntraced(function* ({ params: { username } }) {
        const { records } = yield* orNoAccount(profiles.records(username));
        return {
          data: personalBestsOf(records),
          tables: personalBestTablesOf(records),
        };
      }),

      killCounts: Effect.fnUntraced(function* ({ params: { username } }) {
        const { records } = yield* orNoAccount(profiles.records(username));
        return { data: nonHiscoreKillCountsOf(records) };
      }),

      activities: ({ params: { username }, query }) =>
        activities
          .ofPlayer(username, query)
          .pipe(orFeedFailure("Account"), Effect.map(toPlayerActivities)),

      model: ({ params: { username }, request }) =>
        Effect.flatMap(
          models.servePlayer(username, request.headers),
          Effect.fromOption(notFound("Model")),
        ),

      petModel: ({ params: { username }, request }) =>
        Effect.flatMap(
          models.servePet(username, request.headers),
          Effect.fromOption(notFound("Pet model")),
        ),

      full: ({ params: { username } }) =>
        profiles.player(username).pipe(orNoAccount, Effect.map(fullProfileOf)),
    });
  }),
);
