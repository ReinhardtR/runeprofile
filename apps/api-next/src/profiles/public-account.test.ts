import { assert, describe, it } from "@effect/vitest";

import { Timestamp } from "@runeprofile/database";
import { accountTypeOf } from "@runeprofile/domain/account";

import type { PlayerRow } from "./profiles-sql.ts";
import { combatTasksOf, fullProfileOf, summaryOf } from "./public-account.ts";

const PET_SNAKELING = 12921;

const AT = Timestamp.Timestamp.make("2026-01-01 00:00:00");

/** Someone we know nothing about yet. */
const nobody: PlayerRow = {
  username: "Example",
  accountType: accountTypeOf(0),
  gimGroupSize: null,
  clan: null,
  groupName: null,
  createdAt: AT,
  updatedAt: AT,
  xp: null,
  quests: { started: [], finished: [] },
  diaries: { tiers: [], counts: [] },
  combatAchievements: { varps: null, tiers: [] },
  items: { ids: [], quantities: [], loggedAt: [] },
  records: { killCounts: {}, personalBests: {} },
};

describe("an account in the public API", () => {
  it("has everything at zero without any data", () => {
    const { skills, quests, collectionLog, achievementDiaries } =
      summaryOf(nobody);
    assert.deepStrictEqual(skills, { totalLevel: 0, totalXp: 0 });
    assert.strictEqual(quests.notStarted, quests.total);
    assert.strictEqual(quests.earnedPoints, 0);
    assert.strictEqual(collectionLog.obtained, 0);
    assert.isTrue(achievementDiaries.every(({ completed }) => completed === 0));

    const full = fullProfileOf(nobody);
    assert.isTrue(
      full.skills.every(({ xp, level }) => xp === 0 && level === 1),
    );
    assert.lengthOf(full.combatAchievements, 6);
  });

  it("has no combat achievement points while we don't know the tasks", () => {
    const known: PlayerRow = {
      ...nobody,
      combatAchievements: { varps: {}, tiers: [] },
    };
    assert.isNull(summaryOf(nobody).combatAchievementPoints);
    assert.strictEqual(summaryOf(known).combatAchievementPoints, 0);
    assert.isNull(fullProfileOf(nobody).combatAchievementPoints);
    assert.strictEqual(fullProfileOf(known).combatAchievementPoints, 0);
    // The list of tasks never said that it doesn't know.
    assert.strictEqual(combatTasksOf(nobody).totalPoints, 0);
  });

  it("counts an item in the log as soon as it is saved, but only in the summary", () => {
    const row: PlayerRow = {
      ...nobody,
      items: { ids: [PET_SNAKELING], quantities: [0], loggedAt: [""] },
    };
    assert.strictEqual(summaryOf(row).collectionLog.obtained, 1);
    assert.strictEqual(fullProfileOf(row).collectionLog.obtained, 0);
  });
});
