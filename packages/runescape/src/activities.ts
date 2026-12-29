import { z } from "zod";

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

const activityEventTypeValues = Object.values(ActivityEventType) as [
  ActivityEventTypeValue,
  ...ActivityEventTypeValue[],
];

export const ActivityEventTypeSchema = z.enum(activityEventTypeValues);

export const LevelUpEventSchema = z.object({
  type: z.literal(ActivityEventType.LEVEL_UP),
  data: z.object({
    name: z.string(),
    level: z.number(),
  }),
});
export type LevelUpEvent = z.infer<typeof LevelUpEventSchema>;

export const NewItemObtainedEventSchema = z.object({
  type: z.literal(ActivityEventType.NEW_ITEM_OBTAINED),
  data: z.object({
    itemId: z.number(),
  }),
});
export type NewItemObtainedEvent = z.infer<typeof NewItemObtainedEventSchema>;

export const AchievementDiaryTierCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED),
  data: z.object({
    areaId: z.number(),
    tier: z.number(),
  }),
});
export type AchievementDiaryTierCompletedEvent = z.infer<
  typeof AchievementDiaryTierCompletedEventSchema
>;

export const CombatAchievementTierCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TIER_COMPLETED),
  data: z.object({
    tierId: z.number(),
  }),
});
export type CombatAchievementTierCompletedEvent = z.infer<
  typeof CombatAchievementTierCompletedEventSchema
>;

export const CombatAchievementTierReachedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED),
  data: z.object({
    tierId: z.number(),
  }),
});
export type CombatAchievementTierReachedEvent = z.infer<
  typeof CombatAchievementTierReachedEventSchema
>;

export const CombatAchievementTaskCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED),
  data: z.object({
    taskIndex: z.number(),
  }),
});
export type CombatAchievementTaskCompletedEvent = z.infer<
  typeof CombatAchievementTaskCompletedEventSchema
>;

export const QuestCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.QUEST_COMPLETED),
  data: z.object({
    questId: z.number(),
  }),
});
export type QuestCompletedEvent = z.infer<typeof QuestCompletedEventSchema>;

export const MaxedEventSchema = z.object({
  type: z.literal(ActivityEventType.MAXED),
  data: z.object({}),
});
export type MaxedEvent = z.infer<typeof MaxedEventSchema>;

export const XpMilestoneEventSchema = z.object({
  type: z.literal(ActivityEventType.XP_MILESTONE),
  data: z.object({
    name: z.string(),
    xp: z.number(),
  }),
});
export type XpMilestoneEvent = z.infer<typeof XpMilestoneEventSchema>;

export const ValuableDropThreshold = 1_000_000;
export const ValuableDropEventSchema = z.object({
  type: z.literal(ActivityEventType.VALUABLE_DROP),
  data: z.object({
    itemId: z.number(),
    value: z.number(),
  }),
});
export type ValuableDropEvent = z.infer<typeof ValuableDropEventSchema>;

/**
 * A pet drop, first or duplicate. A first pet is also a new collection log
 * item, so it comes with a `new_item_obtained` event for the same item.
 */
export const PetObtainedEventSchema = z.object({
  type: z.literal(ActivityEventType.PET_OBTAINED),
  data: z.object({
    itemId: z.number(),
    /** 1 for a first pet, or how many a duplicate brings the player to. */
    count: z.number().int().min(1),
  }),
});
export type PetObtainedEvent = z.infer<typeof PetObtainedEventSchema>;
export const KcMilestoneEventSchema = z.object({
  type: z.literal(ActivityEventType.KC_MILESTONE),
  data: z.object({
    /** The boss or activity's name on the hiscores. */
    boss: z.string(),
    kc: z.number(),
  }),
});
export type KcMilestoneEvent = z.infer<typeof KcMilestoneEventSchema>;

export const ActivityEventSchema = z.discriminatedUnion("type", [
  LevelUpEventSchema,
  NewItemObtainedEventSchema,
  AchievementDiaryTierCompletedEventSchema,
  CombatAchievementTierCompletedEventSchema,
  CombatAchievementTierReachedEventSchema,
  CombatAchievementTaskCompletedEventSchema,
  QuestCompletedEventSchema,
  MaxedEventSchema,
  XpMilestoneEventSchema,
  ValuableDropEventSchema,
  PetObtainedEventSchema,
  KcMilestoneEventSchema,
]);

export type ActivityEvent = z.infer<typeof ActivityEventSchema>;
