import { Schema, Struct } from "effect";

import type { CombatAchievementTask } from "@runeprofile/runescape";

import {
  CaBosses,
  CaCompletion,
  CaTaskType,
  CaView,
  type ProfileSearch,
} from "../search.ts";
import type { CaProgress } from "./progress.ts";

export const CaFilters = Schema.Struct({
  view: CaView,
  /** Zero for all of them. */
  tierId: Schema.Finite,
  type: CaTaskType,
  monster: Schema.String,
  completion: CaCompletion,
  /** What the list of bosses shows. */
  bosses: CaBosses,
});
export type CaFilters = typeof CaFilters.Type;

export const CaFilterChanges = CaFilters.mapFields(
  Struct.map(Schema.optionalKey),
);
export interface CaFilterChanges extends Schema.Schema.Type<
  typeof CaFilterChanges
> {}

const DEFAULTS: CaFilters = {
  view: "tasks",
  tierId: 0,
  type: "all",
  monster: "all",
  completion: "all",
  bosses: "all",
};

export const NO_TASK_FILTERS: CaFilterChanges = Struct.omit(DEFAULTS, [
  "view",
  "bosses",
]);

export const activeTaskFilters = (filters: CaFilters) =>
  [
    filters.tierId !== DEFAULTS.tierId,
    filters.type !== DEFAULTS.type,
    filters.monster !== DEFAULTS.monster,
    filters.completion !== DEFAULTS.completion,
  ].filter(Boolean).length;

export const filtersOf = (search: ProfileSearch): CaFilters => ({
  view: search["ca-view"] ?? DEFAULTS.view,
  tierId: search["ca-tier"] ?? DEFAULTS.tierId,
  type: search["ca-type"] ?? DEFAULTS.type,
  monster: search["ca-monster"] ?? DEFAULTS.monster,
  completion: search["ca-completed"] ?? DEFAULTS.completion,
  bosses: search["ca-bosses"] ?? DEFAULTS.bosses,
});

/** The whole URL part of the filters, without the ones at their default. */
export const searchOf = (filters: CaFilters) => {
  const unlessDefault = <K extends keyof CaFilters>(key: K) =>
    filters[key] === DEFAULTS[key] ? undefined : filters[key];
  return {
    "ca-view": unlessDefault("view"),
    "ca-tier": unlessDefault("tierId"),
    "ca-type": unlessDefault("type"),
    "ca-monster": unlessDefault("monster"),
    "ca-completed": unlessDefault("completion"),
    "ca-bosses": unlessDefault("bosses"),
  };
};

export const filterTasks = (
  { tasks, completed }: CaProgress,
  { tierId, type, monster, completion }: CaFilters,
): ReadonlyArray<CombatAchievementTask> =>
  tasks
    .filter(
      (task) =>
        (tierId === 0 || task.tierId === tierId) &&
        (type === "all" || task.type === type) &&
        (monster === "all" || task.monster === monster) &&
        (completion === "all" ||
          completed.has(task.index) === (completion === "completed")),
    )
    .sort((a, b) => a.tierId - b.tierId || a.monster.localeCompare(b.monster));
