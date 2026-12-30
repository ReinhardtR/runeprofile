import { Schema, Struct } from "effect";

import {
  BACKDROPS,
  NAME_EFFECTS,
  PANEL_THEMES,
  SUPPORTER_BADGES,
} from "@runeprofile/runescape";

import { Activity } from "./Activity.ts";

const keysOf = <T extends string>(options: Record<T, string>) =>
  Schema.Literals(Struct.keys(options));

export const AccountType = Schema.Struct({
  id: Schema.Number,
  key: Schema.String,
  name: Schema.String,
});
export interface AccountType extends Schema.Schema.Type<typeof AccountType> {}

export const Clan = Schema.Struct({
  name: Schema.String,
  rank: Schema.Number,
  icon: Schema.Number,
  title: Schema.String,
});
export interface Clan extends Schema.Schema.Type<typeof Clan> {}

export const Badge = keysOf(SUPPORTER_BADGES);
export const NameEffect = keysOf(NAME_EFFECTS);
export const Backdrop = keysOf(BACKDROPS);
export const PanelTheme = keysOf(PANEL_THEMES);

/** What a supporter gets on their profile and next to their name. */
export const Perks = Schema.Struct({
  badge: Badge,
  nameEffect: Schema.optionalKey(NameEffect),
  backdrop: Schema.optionalKey(Backdrop),
  panelTheme: Schema.optionalKey(PanelTheme),
});
export interface Perks extends Schema.Schema.Type<typeof Perks> {}

export const Skill = Schema.Struct({
  name: Schema.String,
  xp: Schema.Number,
});
export interface Skill extends Schema.Schema.Type<typeof Skill> {}

export const Quest = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  state: Schema.Number,
  type: Schema.Number,
  points: Schema.Number,
});
export interface Quest extends Schema.Schema.Type<typeof Quest> {}

export const Item = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  quantity: Schema.Number,
  createdAt: Schema.String,
});
export interface Item extends Schema.Schema.Type<typeof Item> {}

export const KillCount = Schema.Struct({
  page: Schema.String,
  label: Schema.String,
  count: Schema.Number,
});
export interface KillCount extends Schema.Schema.Type<typeof KillCount> {}

export const PersonalBest = Schema.Struct({
  page: Schema.String,
  label: Schema.String,
  seconds: Schema.Number,
  extra: Schema.Boolean,
});
export interface PersonalBest extends Schema.Schema.Type<typeof PersonalBest> {}

export const PersonalBestTable = Schema.Struct({
  page: Schema.String,
  columns: Schema.Array(Schema.String),
  rows: Schema.Array(
    Schema.Struct({
      label: Schema.String,
      seconds: Schema.Array(Schema.NullOr(Schema.Number)),
    }),
  ),
});
export interface PersonalBestTable extends Schema.Schema.Type<
  typeof PersonalBestTable
> {}

export const DiaryTier = Schema.Struct({
  areaId: Schema.Number,
  area: Schema.String,
  tierIndex: Schema.Number,
  tierName: Schema.String,
  completedCount: Schema.Number,
  tasksCount: Schema.Number,
});
export interface DiaryTier extends Schema.Schema.Type<typeof DiaryTier> {}

export const CombatAchievementTier = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  completedCount: Schema.Number,
  tasksCount: Schema.Number,
});
export interface CombatAchievementTier extends Schema.Schema.Type<
  typeof CombatAchievementTier
> {}

export const Profile = Schema.Struct({
  username: Schema.String,
  nameContested: Schema.Boolean,
  accountType: AccountType,
  clan: Schema.NullOr(Clan),
  groupName: Schema.NullOr(Schema.String),
  defaultClogPage: Schema.NullOr(Schema.String),
  perks: Schema.NullOr(Perks),
  recentItems: Schema.Array(Activity),
  recentActivities: Schema.Array(Activity),
  skills: Schema.Array(Skill),
  quests: Schema.Array(Quest),
  items: Schema.Array(Item),
  nonHiscoreKillCounts: Schema.Array(KillCount),
  personalBests: Schema.Array(PersonalBest),
  personalBestTables: Schema.Array(PersonalBestTable),
  achievementDiaryTiers: Schema.Array(DiaryTier),
  combatAchievementTiers: Schema.Array(CombatAchievementTier),
  combatAchievementVarps: Schema.NullOr(
    Schema.Record(Schema.String, Schema.Number),
  ),
  totalCombatAchievementPoints: Schema.Number,
  combatAchievementTierReached: Schema.Number,
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
export interface Profile extends Schema.Schema.Type<typeof Profile> {}
