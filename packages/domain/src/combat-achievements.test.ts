import { assert, describe, it } from "@effect/vitest";
import { Number } from "effect";

import {
  COMBAT_ACHIEVEMENT_TASKS,
  COMBAT_ACHIEVEMENT_TIERS,
  COMBAT_ACHIEVEMENT_VARPS,
} from "@runeprofile/runescape/combat-achievements";

import { combatAchievementsOf } from "./combat-achievements.ts";

const TIERS = [{ id: 2, completedCount: 5 }];
const ACCOUNT = { accountTypeId: 0, gimGroupSize: null };

describe("combatAchievementsOf", () => {
  it("knows no points without the tasks", () => {
    assert.deepStrictEqual(
      combatAchievementsOf({ varps: null, tiers: TIERS }, ACCOUNT),
      { tiers: TIERS, points: null, tierReached: null },
    );
  });

  it("goes by the tasks once it has them", () => {
    const { tiers, points, tierReached } = combatAchievementsOf(
      { varps: {}, tiers: TIERS },
      ACCOUNT,
    );
    assert.lengthOf(tiers, COMBAT_ACHIEVEMENT_TIERS.length);
    assert.isTrue(tiers.every(({ completedCount }) => completedCount === 0));
    assert.strictEqual(points, 0);
    assert.isNull(tierReached);
  });

  it("counts every task", () => {
    const varps = Object.fromEntries(
      COMBAT_ACHIEVEMENT_VARPS.map((id) => [id, -1]),
    );
    const { tiers, tierReached } = combatAchievementsOf(
      { varps, tiers: [] },
      ACCOUNT,
    );
    assert.strictEqual(
      Number.sumAll(tiers.map(({ completedCount }) => completedCount)),
      COMBAT_ACHIEVEMENT_TASKS.length,
    );
    assert.strictEqual(tierReached, 6);
  });
});
