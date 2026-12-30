import { Schema } from "effect";

import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape/collection-log";
import { TRACKED_ITEM_NAMES } from "@runeprofile/runescape/loot-sources";

const variant = <const Type extends string, Data extends Schema.Struct.Fields>(
  type: Type,
  data: Data,
) => Schema.Struct({ type: Schema.tag(type), data: Schema.Struct(data) });

export const Activity = Schema.Union([
  variant("level_up", { name: Schema.String, level: Schema.Finite }),
  variant("new_item_obtained", { itemId: Schema.Finite }),
  variant("achievement_diary_tier_completed", {
    areaId: Schema.Finite,
    tier: Schema.Finite,
  }),
  variant("combat_achievement_tier_completed", { tierId: Schema.Finite }),
  variant("combat_achievement_tier_reached", { tierId: Schema.Finite }),
  variant("combat_achievement_task_completed", { taskIndex: Schema.Finite }),
  variant("quest_completed", { questId: Schema.Finite }),
  variant("maxed", {}),
  variant("xp_milestone", { name: Schema.String, xp: Schema.Finite }),
  variant("valuable_drop", { itemId: Schema.Finite, value: Schema.Finite }),
  // 1 for a first pet, or how many a duplicate brings the player to.
  variant("pet_obtained", { itemId: Schema.Finite, count: Schema.Finite }),
  variant("kc_milestone", { boss: Schema.String, kc: Schema.Finite }),
]).pipe(Schema.toTaggedUnion("type"));
export type Activity = typeof Activity.Type;
export type ActivityOf<Type extends ActivityType> = Extract<
  Activity,
  { readonly type: Type }
>;

export const ActivityType = Schema.Literals(Activity.discriminants);
export type ActivityType = Activity["type"];

export const itemNameOf = (itemId: number): string | undefined =>
  COLLECTION_LOG_ITEMS[itemId];

/** Any priced item can drop, so this list is much longer than the log's. */
export const droppedItemNameOf = (itemId: number): string | undefined =>
  TRACKED_ITEM_NAMES[itemId] ?? itemNameOf(itemId);
