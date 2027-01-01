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

describe("many of a kind at once", () => {
  it("start with the fifth", () => {
    assert.deepStrictEqual(topicsOf(items(4)), items(4));
    assert.deepStrictEqual(topicsOf(items(5)), [
      { type: "many_items", activities: items(5) },
    ]);
    assert.deepStrictEqual(topicsOf(levels(4)), levels(4));
    assert.deepStrictEqual(topicsOf(levels(5)), [
      { type: "many_levels", activities: levels(5) },
    ]);
  });

  it("are counted for each kind", () => {
    const few = [...levels(4), ...items(4), ...Array.replicate(drop, 30)];
    assert.deepStrictEqual(topicsOf(few), few);
    assert.deepStrictEqual(typesOf([level(99), ...items(5), item(99)]), [
      "level_up",
      "many_items",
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

  it("keep both levels of the same skill", () => {
    const all = [level(70), level(75), ...levels(3)];
    assert.deepStrictEqual(topicsOf(all), [
      { type: "many_levels", activities: all },
    ]);
  });
});

it.prop(
  "every activity is in exactly one topic",
  [Schema.Array(Activity).check(Schema.isBetweenLength(8, 60))],
  ([activities]) => {
    const topics = topicsOf(activities);
    assert.sameMembers(topics.flatMap(activitiesOf), [...activities]);
    for (const topic of topics) {
      if ("activities" in topic) assert.isAtLeast(topic.activities.length, 5);
    }
  },
);
