import type { ActivityType } from "@runeprofile/domain/activity";

interface FeedFilterOptions {
  readonly label: string;
  readonly types: ReadonlyArray<ActivityType>;
}

export const FEED_FILTERS = {
  log: { label: "Log", types: ["new_item_obtained", "pet_obtained"] },
  drops: { label: "Drops", types: ["valuable_drop"] },
  levels: { label: "Levels", types: ["level_up", "xp_milestone", "maxed"] },
  combat: {
    label: "Combat",
    types: [
      "combat_achievement_task_completed",
      "combat_achievement_tier_reached",
      "kc_milestone",
    ],
  },
  quests: {
    label: "Quests",
    types: ["quest_completed", "achievement_diary_tier_completed"],
  },
} satisfies Record<string, FeedFilterOptions>;
export type FeedFilter = keyof typeof FEED_FILTERS;
