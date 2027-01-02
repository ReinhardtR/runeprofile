import { expect, test } from "vitest";

import {
  CLIENT_KILL_COUNT_KEYS,
  TRACKED_VARBITS,
  TRACKED_VARPS,
  readClientVariables,
} from "./client-variables.ts";

test("tracks every variable once", () => {
  expect(new Set(TRACKED_VARPS).size).toBe(TRACKED_VARPS.length);
  expect(new Set(TRACKED_VARBITS).size).toBe(TRACKED_VARBITS.length);
  expect([...CLIENT_KILL_COUNT_KEYS]).toEqual([
    "clue scrolls (all)",
    "barbarian assault high-level gambles",
    "gnome restaurant easy deliveries",
    "gnome restaurant hard deliveries",
    "guardians of the rift",
    "mastering mixology",
    "tormented demon",
  ]);
});

test("reads what was sent and ignores the rest", () => {
  expect(
    readClientVariables({
      varps: { 3116: -5, 4240: 2073, 999_999: 1 },
      // Karamja medium, Kourend elite, no gambles, hard deliveries
      varbits: { 6288: 19, 7936: 0, 4768: 0, 11961: 32 },
    }),
  ).toEqual({
    combatAchievementVarps: { 3116: -5 },
    achievementDiaryTiers: [
      { areaId: 0, tierIndex: 1, completedCount: 19 },
      { areaId: 11, tierIndex: 3, completedCount: 0 },
    ],
    killCounts: {
      "tormented demon": 2073,
      "gnome restaurant hard deliveries": 32,
    },
  });
});

test("is empty for plugin versions that send none", () => {
  expect(readClientVariables({})).toEqual({
    combatAchievementVarps: {},
    achievementDiaryTiers: [],
    killCounts: {},
  });
});
