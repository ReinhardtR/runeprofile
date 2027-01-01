import { assert, describe, it } from "@effect/vitest";
import { Array, Schema } from "effect";

import { Activity } from "@runeprofile/domain/activity";

import { type Topic, topicsOf } from "./topics.ts";

const item = (itemId: number) => ({
  type: "new_item_obtained" as const,
  data: { itemId },
});
const items = (count: number) => Array.makeBy(count, item);
const level = (level: number, name = "Attack") => ({
  type: "level_up" as const,
  data: { name, level },
});
const levels = (count: number) => Array.makeBy(count, (i) => level(99 - i));
const maxed: Activity = { type: "maxed", data: {} };
const drop: Activity = {
  type: "valuable_drop",
  data: { itemId: 0, value: 1_000_000 },
};

const typesOf = (activities: ReadonlyArray<Activity>) =>
  topicsOf(activities).map(({ type }) => type);
const activitiesOf = (topic: Topic): ReadonlyArray<Activity> =>
  "activities" in topic ? topic.activities : [topic];

describe("many activities at once", () => {
  it("start with the eleventh", () => {
    assert.deepStrictEqual(topicsOf(items(10)), items(10));
    assert.deepStrictEqual(topicsOf(items(11)), [
      { type: "many_items", activities: items(11) },
    ]);
  });

  it("put items and levels together, each apart, after the rest", () => {
    assert.deepStrictEqual(typesOf([...levels(5), drop, ...items(5), maxed]), [
      "valuable_drop",
      "maxed",
      "many_items",
      "many_levels",
    ]);
  });

  it("leave the only one of a kind as it is", () => {
    assert.deepStrictEqual(typesOf([level(99), ...items(10)]), [
      "level_up",
      "many_items",
    ]);
    assert.deepStrictEqual(
      typesOf([item(1), level(99), ...Array.replicate(drop, 9)]),
      ["new_item_obtained", "level_up", ...Array.replicate("valuable_drop", 9)],
    );
  });

  it("keep both levels of the same skill", () => {
    const both = [level(70), level(75)];
    const topics = topicsOf([...both, ...Array.replicate(drop, 9)]);
    assert.deepStrictEqual(topics.at(-1), {
      type: "many_levels",
      activities: both,
    });
  });
});

it.prop(
  "every activity is in exactly one topic",
  [Schema.Array(Activity).check(Schema.isBetweenLength(8, 60))],
  ([activities]) => {
    const topics = topicsOf(activities);
    assert.sameMembers(topics.flatMap(activitiesOf), [...activities]);
    if (activities.length <= 10) assert.deepStrictEqual(topics, activities);
    for (const topic of topics) {
      if ("activities" in topic) assert.isAbove(topic.activities.length, 1);
    }
  },
);
