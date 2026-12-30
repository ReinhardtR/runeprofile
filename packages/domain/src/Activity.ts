import { Schema } from "effect";

const variant = <const Type extends string, Data extends Schema.Struct.Fields>(
  type: Type,
  data: Data,
) => Schema.Struct({ type: Schema.tag(type), data: Schema.Struct(data) });

const number = (description: string) => Schema.Finite.annotate({ description });
const string = (description: string) => Schema.String.annotate({ description });

/** The descriptions end up in the docs of the public API. */
export const Activity = Schema.Union([
  variant("level_up", {
    name: string("Skill name"),
    level: number("New level reached"),
  }),
  variant("new_item_obtained", { itemId: number("Collection log item ID") }),
  variant("achievement_diary_tier_completed", {
    areaId: number("Achievement diary area ID"),
    tier: number("Diary tier index (0=Easy, 1=Medium, 2=Hard, 3=Elite)"),
  }),
  variant("combat_achievement_tier_completed", {
    tierId: number("Combat achievement tier ID"),
  }),
  variant("combat_achievement_tier_reached", {
    tierId: number(
      "Combat achievement tier ID whose points threshold the player reached",
    ),
  }),
  variant("combat_achievement_task_completed", {
    taskIndex: number(
      "Task index, as in the combat achievement tasks endpoint",
    ),
  }),
  variant("quest_completed", { questId: number("Quest ID") }),
  Schema.Struct({
    type: Schema.tag("maxed"),
    data: Schema.Record(Schema.String, Schema.Never),
  }),
  variant("xp_milestone", {
    name: string("Skill name"),
    xp: number("XP milestone reached"),
  }),
  variant("valuable_drop", {
    itemId: number("Item ID"),
    value: number("Estimated value in gold pieces"),
  }),
  variant("pet_obtained", {
    itemId: number("Collection log item ID"),
    count: number(
      "1 for a first pet, which also has a new_item_obtained activity. For a duplicate, how many of the pet the player has now obtained",
    ),
  }),
  variant("kc_milestone", {
    boss: string("Boss or activity name on the hiscores"),
    kc: number("Kill count milestone reached"),
  }),
]).pipe(Schema.toTaggedUnion("type"));
export type Activity = typeof Activity.Type;
export type ActivityOf<Type extends ActivityType> = Extract<
  Activity,
  { readonly type: Type }
>;

export const ActivityType = Schema.Literals(Activity.discriminants);
export type ActivityType = Activity["type"];
