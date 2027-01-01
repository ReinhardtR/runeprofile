import { Schema } from "effect";

import { Activity } from "@runeprofile/domain/activity";

const { level_up: isLevel, new_item_obtained: isItem } = Activity.guards;

/** What one card or embed is about: one activity, or many of the same kind. */
export const Topic = Schema.Union([
  ...Activity.members,
  Schema.Struct({
    type: Schema.tag("many_items"),
    activities: Schema.Array(Activity.cases.new_item_obtained),
  }),
  Schema.Struct({
    type: Schema.tag("many_levels"),
    activities: Schema.Array(Activity.cases.level_up),
  }),
]).pipe(Schema.toTaggedUnion("type"));
export type Topic = typeof Topic.Type;

/** With more than this at once, new items share a card, and so do levels. */
const MAX_APART = 10;

/**
 * What a channel hears of the activities it wants. What is rare comes first, as
 * nobody should have to look for it.
 */
export const topicsOf = (
  activities: ReadonlyArray<Activity>,
): ReadonlyArray<Topic> => {
  if (activities.length <= MAX_APART) return activities;
  const items = activities.filter(isItem);
  const levels = activities.filter(isLevel);
  const many = [
    ...(items.length > 1
      ? [{ type: "many_items" as const, activities: items }]
      : []),
    ...(levels.length > 1
      ? [{ type: "many_levels" as const, activities: levels }]
      : []),
  ];
  const combined = new Set<Activity>(
    many.flatMap(({ activities }): ReadonlyArray<Activity> => activities),
  );
  return [...activities.filter((activity) => !combined.has(activity)), ...many];
};
