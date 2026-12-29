import { z } from "zod";

import {
  COLLECTION_LOG_TABS,
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TASK_TYPES,
} from "@runeprofile/runescape";

/** Everything about a profile page that lives in its URL. */

export const COLLECTION_LOG_PAGES: string[] = COLLECTION_LOG_TABS.flatMap(
  (tab) => tab.pages.map((page) => page.name.toLowerCase()),
);

const TABS = ["skills", "quests", "diaries", "cas"] as const;
const MAIN_PANELS = ["cas", "clog"] as const;
const CA_VIEWS = ["tasks", "bosses"] as const;
const CA_COMPLETION = ["all", "completed", "incomplete"] as const;
const CA_TYPES = ["all", ...COMBAT_ACHIEVEMENT_TASK_TYPES] as const;
const CA_MONSTERS = new Set(
  COMBAT_ACHIEVEMENT_TASKS.map((task) => task.monster),
);

export const profileSearchSchema = z.object({
  page: z
    .string()
    .transform((value) => value.toLowerCase())
    .refine((value) => COLLECTION_LOG_PAGES.includes(value))
    .optional()
    .catch(undefined),
  tab: z.enum(TABS).optional().catch(undefined),
  "ca-tier": z.coerce.number().int().min(0).max(6).optional().catch(undefined),
  "ca-view": z.enum(CA_VIEWS).optional().catch(undefined),
  "ca-monster": z
    .string()
    .refine((value) => CA_MONSTERS.has(value))
    .optional()
    .catch(undefined),
  "ca-type": z.enum(CA_TYPES).optional().catch(undefined),
  "ca-completed": z.enum(CA_COMPLETION).optional().catch(undefined),
  "ca-panel": z.enum(MAIN_PANELS).optional().catch(undefined),
});

export type ProfileSearch = z.infer<typeof profileSearchSchema>;
export type UpdateProfileSearch = (updates: Partial<ProfileSearch>) => void;

export type ProfileTab = (typeof TABS)[number];
export type MainPanel = (typeof MAIN_PANELS)[number];

/** The combat achievement part of the search, with its defaults filled in. */
export type CaFilters = {
  tierId: number;
  view: (typeof CA_VIEWS)[number];
  monster: string;
  type: (typeof CA_TYPES)[number];
  completion: (typeof CA_COMPLETION)[number];
};

export function getCaFilters(search: ProfileSearch): CaFilters {
  return {
    tierId: search["ca-tier"] ?? 0,
    view: search["ca-view"] ?? "tasks",
    monster: search["ca-monster"] ?? "all",
    type: search["ca-type"] ?? "all",
    completion: search["ca-completed"] ?? "all",
  };
}

/** Defaults are left out of the URL, so a plain profile link stays plain. */
export function toCaSearch(
  filters: Partial<CaFilters>,
): Partial<ProfileSearch> {
  const search: Partial<ProfileSearch> = {};
  if ("tierId" in filters) search["ca-tier"] = filters.tierId || undefined;
  if ("view" in filters) {
    search["ca-view"] = filters.view === "tasks" ? undefined : filters.view;
  }
  if ("monster" in filters) {
    search["ca-monster"] =
      filters.monster === "all" ? undefined : filters.monster;
  }
  if ("type" in filters) {
    search["ca-type"] = filters.type === "all" ? undefined : filters.type;
  }
  if ("completion" in filters) {
    search["ca-completed"] =
      filters.completion === "all" ? undefined : filters.completion;
  }
  return search;
}
