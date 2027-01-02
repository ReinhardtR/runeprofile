export const ActivityEventType = {
  LEVEL_UP: "level_up",
  NEW_ITEM_OBTAINED: "new_item_obtained",
  ACHIEVEMENT_DIARY_TIER_COMPLETED: "achievement_diary_tier_completed",
  COMBAT_ACHIEVEMENT_TIER_COMPLETED: "combat_achievement_tier_completed",
  COMBAT_ACHIEVEMENT_TIER_REACHED: "combat_achievement_tier_reached",
  COMBAT_ACHIEVEMENT_TASK_COMPLETED: "combat_achievement_task_completed",
  QUEST_COMPLETED: "quest_completed",
  MAXED: "maxed",
  XP_MILESTONE: "xp_milestone",
  VALUABLE_DROP: "valuable_drop",
  PET_OBTAINED: "pet_obtained",
  KC_MILESTONE: "kc_milestone",
} as const;

export type ActivityEventTypeValue =
  (typeof ActivityEventType)[keyof typeof ActivityEventType];

export const ValuableDropThreshold = 1_000_000;
