import { describe, expect, test } from "vitest";

import {
  KC_MILESTONE_BOSSES,
  getBossKillCounts,
  getHiscoreBossKillCounts,
  getKcMilestonePassed,
} from "./kc-milestones.ts";

describe("getKcMilestonePassed", () => {
  test.each([
    ["Zulrah", 499, 500, 500],
    ["Zulrah", 99, 100, undefined],
    ["General Graardor", 99, 100, 100],
    ["TzKal-Zuk", 0, 1, 1],
    ["Zulrah", 0, 1, undefined],
    // Only the highest of several
    ["Zulrah", 400, 2_600, 2_500],
    // Passed a while ago
    ["Duke Sucellus", 60, 183, undefined],
    ["Lunar Chests", 40, 91, undefined],
    ["Yama", 90, 110, 100],
    ["Yama", 90, 111, undefined],
    ["TzKal-Zuk", 4, 6, 5],
    // Already there, or going down
    ["Zulrah", 500, 501, undefined],
    ["Zulrah", 505, 480, undefined],
    // Past the last step
    ["Zulrah", 10_001, 14_999, undefined],
    ["Zulrah", 14_999, 15_000, 15_000],
    ["Sol Heredit", 199, 201, 200],
    ["Theatre of Blood", 1_000, 1_999, undefined],
    ["Theatre of Blood", 1_999, 2_000, 2_000],
    ["Some New Boss", 99, 100, 100],
  ])("%s %i -> %i", (boss, oldKc, newKc, expected) => {
    expect(getKcMilestonePassed(boss, oldKc, newKc)).toBe(expected);
  });
});

test("covers every hiscore boss once, with its Chat Commands keys", () => {
  expect(KC_MILESTONE_BOSSES.get("The Hueycoatl")).toEqual([
    "hueycoatl",
    "the hueycoatl",
  ]);
  expect(KC_MILESTONE_BOSSES.get("Mimic")).toEqual(["mimic"]);
  expect(KC_MILESTONE_BOSSES.size).toBeGreaterThan(65);
  expect(KC_MILESTONE_BOSSES.has("Clue Scrolls (all)")).toBe(false);
});

test("reads Chat Commands counts, ignoring unknown keys", () => {
  expect(
    getBossKillCounts({
      "royal titans": 200,
      "the royal titans": 340,
      zulrah: 5,
      "your mom": 2_147_483_647,
    }),
  ).toEqual({ "The Royal Titans": 340, Zulrah: 5 });
});

test("reads hiscore counts, ignoring unranked and other activities", () => {
  const activity = (name: string, score: number) => ({
    id: 0,
    name,
    rank: 1,
    score,
  });
  expect(
    getHiscoreBossKillCounts({
      activities: [
        activity("Zulrah", 512),
        activity("Vorkath", -1),
        activity("Clue Scrolls (hard)", 900),
      ],
    }),
  ).toEqual({ Zulrah: 512 });
});
