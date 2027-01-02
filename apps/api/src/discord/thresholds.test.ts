import { assert, describe, it } from "@effect/vitest";

import type { ActivityType } from "@runeprofile/domain/activity";
import { getActivityThresholdConfig } from "@runeprofile/runescape/activity-filters";

import { parseThreshold, suggestThresholds } from "./thresholds.ts";

const configOf = (type: ActivityType) => {
  const config = getActivityThresholdConfig(type);
  assert.isDefined(config);
  return config;
};
const DROP = configOf("valuable_drop");
const QUEST = configOf("quest_completed");

describe("a threshold", () => {
  const parse = (typed: string) => parseThreshold(DROP, typed);

  it("can be a number", () => {
    assert.strictEqual(parse("50"), 50);
    assert.strictEqual(parse("5,000,000"), 5_000_000);
    assert.strictEqual(parse("5 000 000"), 5_000_000);
  });

  it("can be short", () => {
    assert.strictEqual(parse("750k"), 750_000);
    assert.strictEqual(parse("5M"), 5_000_000);
    assert.strictEqual(parse("1.5b"), 1_500_000_000);
    assert.strictEqual(parse(" 25m "), 25_000_000);
  });

  it("can be a name", () => {
    assert.strictEqual(
      parseThreshold(QUEST, " experienced "),
      parseThreshold(QUEST, "2"),
    );
    assert.isUndefined(parseThreshold(QUEST, "nope"));
  });

  for (const typed of ["", "abc", "5mm", "-5", "1.5", "m"]) {
    it(`isn't "${typed}"`, () => {
      assert.isUndefined(parse(typed));
    });
  }
});

describe("suggestions", () => {
  it("start with what is typed", () => {
    assert.strictEqual(suggestThresholds(DROP, "3m")[0], 3_000_000);
    assert.deepStrictEqual(suggestThresholds(DROP, ""), DROP.suggestions);
  });

  it("are the ones that have it in their name", () => {
    const names = suggestThresholds(QUEST, "master").map(QUEST.format);
    assert.deepStrictEqual(names, ["Master", "Grandmaster"]);
  });

  it("leave out what is too high", () => {
    assert.notInclude(suggestThresholds(QUEST, "99"), 99);
  });
});
