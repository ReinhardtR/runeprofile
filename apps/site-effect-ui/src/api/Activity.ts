import { Schema } from "effect";

const common = {
  /** Left out of the ones that come with a profile. */
  id: Schema.optionalKey(Schema.String),
  createdAt: Schema.String,
};

export const Activity = Schema.Union([
  Schema.Struct({
    ...common,
    type: Schema.tag("level_up"),
    data: Schema.Struct({ name: Schema.String, level: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("new_item_obtained"),
    data: Schema.Struct({ itemId: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("achievement_diary_tier_completed"),
    data: Schema.Struct({ areaId: Schema.Finite, tier: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("combat_achievement_tier_completed"),
    data: Schema.Struct({ tierId: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("combat_achievement_tier_reached"),
    data: Schema.Struct({ tierId: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("combat_achievement_task_completed"),
    data: Schema.Struct({ taskIndex: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("quest_completed"),
    data: Schema.Struct({ questId: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("maxed"),
    data: Schema.Struct({}),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("xp_milestone"),
    data: Schema.Struct({ name: Schema.String, xp: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("valuable_drop"),
    itemName: Schema.optionalKey(Schema.String),
    data: Schema.Struct({ itemId: Schema.Finite, value: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("pet_obtained"),
    data: Schema.Struct({ itemId: Schema.Finite, count: Schema.Finite }),
  }),
  Schema.Struct({
    ...common,
    type: Schema.tag("kc_milestone"),
    data: Schema.Struct({ boss: Schema.String, kc: Schema.Finite }),
  }),
]).pipe(Schema.toTaggedUnion("type"));
export type Activity = typeof Activity.Type;

export const ActivityPage = Schema.Struct({
  activities: Schema.Array(Activity),
  nextCursor: Schema.NullOr(Schema.String),
});
export interface ActivityPage extends Schema.Schema.Type<typeof ActivityPage> {}
