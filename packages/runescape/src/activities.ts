import type { ActivityEventType } from "./activity-types.ts";

export * from "./activity-types.ts";

type Event<Type extends keyof typeof ActivityEventType, Data> = {
  type: (typeof ActivityEventType)[Type];
  data: Data;
};

export type LevelUpEvent = Event<"LEVEL_UP", { name: string; level: number }>;
export type NewItemObtainedEvent = Event<
  "NEW_ITEM_OBTAINED",
  { itemId: number }
>;
export type AchievementDiaryTierCompletedEvent = Event<
  "ACHIEVEMENT_DIARY_TIER_COMPLETED",
  { areaId: number; tier: number }
>;
export type CombatAchievementTierCompletedEvent = Event<
  "COMBAT_ACHIEVEMENT_TIER_COMPLETED",
  { tierId: number }
>;
export type CombatAchievementTierReachedEvent = Event<
  "COMBAT_ACHIEVEMENT_TIER_REACHED",
  { tierId: number }
>;
export type CombatAchievementTaskCompletedEvent = Event<
  "COMBAT_ACHIEVEMENT_TASK_COMPLETED",
  { taskIndex: number }
>;
export type QuestCompletedEvent = Event<"QUEST_COMPLETED", { questId: number }>;
export type MaxedEvent = Event<"MAXED", {}>;
export type XpMilestoneEvent = Event<
  "XP_MILESTONE",
  { name: string; xp: number }
>;
export type ValuableDropEvent = Event<
  "VALUABLE_DROP",
  { itemId: number; value: number }
>;
/**
 * A pet drop, first or duplicate. A first pet is also a new collection log
 * item, so it comes with a `new_item_obtained` event for the same item.
 */
export type PetObtainedEvent = Event<
  "PET_OBTAINED",
  {
    itemId: number;
    /** 1 for a first pet, or how many a duplicate brings the player to. */
    count: number;
  }
>;
export type KcMilestoneEvent = Event<
  "KC_MILESTONE",
  {
    /** The boss or activity's name on the hiscores. */
    boss: string;
    kc: number;
  }
>;

export type ActivityEvent =
  | LevelUpEvent
  | NewItemObtainedEvent
  | AchievementDiaryTierCompletedEvent
  | CombatAchievementTierCompletedEvent
  | CombatAchievementTierReachedEvent
  | CombatAchievementTaskCompletedEvent
  | QuestCompletedEvent
  | MaxedEvent
  | XpMilestoneEvent
  | ValuableDropEvent
  | PetObtainedEvent
  | KcMilestoneEvent;
