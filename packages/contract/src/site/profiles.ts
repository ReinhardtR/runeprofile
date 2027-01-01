import { Schema, Tuple } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import {
  Counter,
  KillCount,
  PersonalBest,
  PersonalBestTable,
} from "@runeprofile/domain/boss-records";
import { ClanRank } from "@runeprofile/domain/clan";
import { NamePerks, Perks } from "@runeprofile/domain/perks";

import { CachePolicy } from "../cache-policy.ts";
import { ActivityTypes, isStorable, pageFields, pageQuery } from "../paging.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";
import {
  AccountNotFound,
  Banned,
  CollectionLogPageNotFound,
  InvalidCursor,
  withCode,
} from "./errors.ts";
import { AccountIdParam, Username } from "./players.ts";

const Name = Schema.String;
const Count = Schema.Finite;

/** Of a valuable drop. The list of names is too big for the browser. */
const itemName = Schema.optionalKey(Name);

export const PlayerClan = Schema.Struct({ name: Name, ...ClanRank.fields });
export interface PlayerClan extends Schema.Schema.Type<typeof PlayerClan> {}

const RecentActivity = Activity.mapMembers(
  Tuple.map(Schema.fieldsAssign({ createdAt: Schema.String, itemName })),
);
export type RecentActivity = typeof RecentActivity.Type;

export const Profile = Schema.Struct({
  username: Name,
  /** Someone else plays with this name now. */
  nameContested: Schema.Boolean,
  accountType: AccountType,
  clan: Schema.NullOr(PlayerClan),
  groupName: Schema.NullOr(Name),
  gimGroupSize: Schema.NullOr(Count),
  defaultClogPage: Schema.NullOr(Name),
  perks: Schema.NullOr(Perks),
  /** New items of the collection log, newest first. */
  recentItems: Schema.Array(
    Schema.Struct({
      ...Activity.cases.new_item_obtained.fields,
      createdAt: Schema.String,
    }),
  ),
  /** All others, newest first. */
  recentActivities: Schema.Array(RecentActivity),
  skills: Schema.Array(Schema.Struct({ name: Name, xp: Count })),
  quests: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Name,
      state: Schema.Finite,
      type: Schema.Finite,
      points: Count,
    }),
  ),
  items: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Name,
      quantity: Count,
      createdAt: Schema.String,
    }),
  ),
  /** The website reads the others from the hiscores. */
  nonHiscoreKillCounts: Schema.Array(KillCount),
  personalBests: Schema.Array(PersonalBest),
  personalBestTables: Schema.Array(PersonalBestTable),
  achievementDiaryTiers: Schema.Array(
    Schema.Struct({
      areaId: Schema.Finite,
      area: Name,
      tierIndex: Schema.Finite,
      tierName: Name,
      completedCount: Count,
      tasksCount: Count,
    }),
  ),
  combatAchievementTiers: Schema.Array(
    Schema.Struct({
      id: Schema.Finite,
      name: Name,
      completedCount: Count,
      tasksCount: Count,
    }),
  ),
  /** Without these the points aren't known either. */
  combatAchievementVarps: Schema.NullOr(
    Schema.Record(Schema.String, Schema.Finite),
  ),
  totalCombatAchievementPoints: Schema.NullOr(Count),
  combatAchievementTierReached: Schema.NullOr(Schema.Finite),
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
export interface Profile extends Schema.Schema.Type<typeof Profile> {}

export const ProfileSearchResult = Schema.Struct({
  username: Name,
  accountType: AccountType,
  perks: Schema.NullOr(NamePerks),
  clanName: Schema.NullOr(Name),
  /** Null when nothing is saved. */
  totalLevel: Schema.NullOr(Count),
});
export interface ProfileSearchResult extends Schema.Schema.Type<
  typeof ProfileSearchResult
> {}

/** Days are numbers, counted from 1970 in UTC. */
const Day = Schema.Int;

const MetricProgress = Schema.Struct({
  name: Name,
  total: Count,
  /** Days without gains are left out. */
  gains: Schema.Array(Schema.Tuple([Day, Count])),
});

export const LoggedItems = Schema.Struct({
  day: Day,
  /** They came in all at once, so nobody knows since when they had them. */
  isOld: Schema.Boolean,
  itemIds: Schema.Array(Schema.Finite),
});
export interface LoggedItems extends Schema.Schema.Type<typeof LoggedItems> {}

const ProgressEvent = Activity.mapMembers(
  Tuple.map(Schema.fieldsAssign({ day: Day, itemName })),
);

/**
 * All there is to show, over all time. The page picks a period itself, so it
 * never has to ask again.
 */
export const Progress = Schema.Struct({
  username: Name,
  accountType: AccountType,
  perks: Schema.NullOr(Perks),
  updatedAt: Schema.String,
  today: Day,
  trackedSince: Schema.NullOr(Day),
  skills: Schema.Array(MetricProgress),
  bosses: Schema.Array(MetricProgress),
  collectionLog: Schema.Array(LoggedItems),
  /** Newest first. */
  events: Schema.Array(ProgressEvent),
});
export interface Progress extends Schema.Schema.Type<typeof Progress> {}

/** For `!log` in the game, and the page on the website. */
export const CollectionLogPage = Schema.Struct({
  name: Name,
  items: Schema.Array(Schema.Struct({ id: Schema.Finite, quantity: Count })),
  /** The lines of the page. */
  counters: Schema.Array(Counter),
  /** The ones for `!log`, in the order we chose. */
  logCounters: Schema.Array(Counter),
});
export interface CollectionLogPage extends Schema.Schema.Type<
  typeof CollectionLogPage
> {}

/** What the plugin wants to know about its own player. */
export const AccountInfo = Schema.Struct({
  username: Name,
  accountType: Name,
  clanName: Schema.NullOr(Name),
  /** Decides if the plugin has a button for it. */
  canCustomizeClan: Schema.Boolean,
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
export interface AccountInfo extends Schema.Schema.Type<typeof AccountInfo> {}

const ProfileActivity = Activity.mapMembers(
  Tuple.map(
    Schema.fieldsAssign({
      id: Schema.String,
      createdAt: Schema.String,
      itemName,
    }),
  ),
);
export type ProfileActivity = typeof ProfileActivity.Type;

const { nextCursor, hasMore } = pageFields("activities");
const Activities = Schema.Struct({
  activities: Schema.Array(ProfileActivity),
  nextCursor,
  hasMore,
});

const { cursor, limit } = pageQuery({ max: 100, default: 10 });
const activitiesQuery = {
  activityTypes: Schema.optionalKey(ActivityTypes),
  cursor,
  limit,
};

const byName = { username: Username };
const byId = { id: AccountIdParam };

export class ProfilesGroup extends HttpApiGroup.make("profiles").add(
  // Every letter that someone types is a search.
  HttpApiEndpoint.get("search", "/profiles", {
    query: { q: Schema.String.check(isStorable) },
    success: Schema.Array(ProfileSearchResult),
  })
    .annotate(RateLimitPolicy, "search")
    .annotate(CachePolicy, {
      cache: "profile-search-v2",
      control: "public, max-age=30, s-maxage=60",
    }),
  HttpApiEndpoint.get("get", "/profiles/:username", {
    params: byName,
    success: Profile,
    error: withCode(AccountNotFound),
  }).annotate(CachePolicy, {
    cache: "profile",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get("progress", "/profiles/:username/progress", {
    params: byName,
    success: Progress,
    error: withCode(AccountNotFound),
  }).annotate(CachePolicy, {
    cache: "profile-progress",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get(
    "collectionLogPage",
    "/profiles/:username/collection-log/:page",
    {
      params: { ...byName, page: Schema.String },
      success: CollectionLogPage,
      error: [withCode(AccountNotFound), withCode(CollectionLogPageNotFound)],
    },
  ).annotate(CachePolicy, {
    cache: "clog-page",
    control: "public, max-age=0, s-maxage=10",
  }),
  HttpApiEndpoint.get("activities", "/profiles/:username/activities", {
    params: byName,
    query: activitiesQuery,
    success: Activities,
    error: [withCode(AccountNotFound), withCode(InvalidCursor)],
  }),
  HttpApiEndpoint.get("account", "/profiles/accounts/:id", {
    params: byId,
    success: AccountInfo,
    error: [withCode(AccountNotFound), withCode(Banned)],
    // The plugin asks often, and keeps the answer for these minutes itself.
  }).annotate(CachePolicy, {
    cache: "account-info",
    control: "public, max-age=300, s-maxage=60",
  }),
  HttpApiEndpoint.get(
    "accountActivities",
    "/profiles/accounts/:id/activities",
    {
      params: byId,
      query: activitiesQuery,
      success: Activities,
      error: withCode(InvalidCursor),
    },
  ),
) {}
