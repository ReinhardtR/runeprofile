import { Schema, SchemaTransformation, Struct } from "effect";

import type { CombatAchievementTaskType } from "@runeprofile/runescape";

export const ProfileTab = Schema.Literals([
  "skills",
  "quests",
  "diaries",
  "cas",
]);
export type ProfileTab = typeof ProfileTab.Type;

export const MainPanel = Schema.Literals(["cas", "clog"]);
export type MainPanel = typeof MainPanel.Type;

export const CaView = Schema.Literals(["tasks", "bosses"]);
export type CaView = typeof CaView.Type;

export const CaCompletion = Schema.Literals(["all", "completed", "incomplete"]);
export type CaCompletion = typeof CaCompletion.Type;

export const CaBosses = Schema.Literals(["all", "incomplete"]);
export type CaBosses = typeof CaBosses.Type;

/** Written out, or every page would download the list of tasks. */
const TASK_TYPES = {
  "Kill Count": true,
  Mechanical: true,
  Perfection: true,
  Restriction: true,
  Speed: true,
  Stamina: true,
} satisfies Record<CombatAchievementTaskType, true>;

export const CaTaskType = Schema.Literals(["all", ...Struct.keys(TASK_TYPES)]);
export type CaTaskType = typeof CaTaskType.Type;

const Lowercase = Schema.String.pipe(
  Schema.decodeTo(Schema.String, SchemaTransformation.toLowerCase()),
);

/**
 * Everything about a profile page that lives in its URL. Defaults are left out,
 * so a plain profile link stays plain.
 */
export const profileSearch = {
  page: Schema.optional(Lowercase),
  tab: Schema.optional(ProfileTab),
  "ca-tier": Schema.optional(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 })),
  ),
  "ca-view": Schema.optional(CaView),
  "ca-monster": Schema.optional(Schema.String),
  "ca-type": Schema.optional(CaTaskType),
  "ca-completed": Schema.optional(CaCompletion),
  "ca-bosses": Schema.optional(CaBosses),
  "ca-panel": Schema.optional(MainPanel),
};

export const ProfileSearch = Schema.Struct(profileSearch);
export type ProfileSearch = typeof ProfileSearch.Type;
