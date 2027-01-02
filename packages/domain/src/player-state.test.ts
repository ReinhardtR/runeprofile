import { assert, describe, it } from "@effect/vitest";

import {
  diaryTiersOf,
  itemsOf,
  knownSkillsOf,
  questsOf,
  skillsOf,
  xpListOf,
} from "./player-state.ts";

describe("what a player has", () => {
  it("leaves out skills we know nothing of", () => {
    const [attack, , strength] = skillsOf([10, 20, 30]);
    const known = skillsOf([10, -1, 30]);
    assert.deepStrictEqual(known, [attack, strength]);
    assert.deepStrictEqual(skillsOf(null), []);
  });

  it("tells a skill without XP from one we never heard of", () => {
    const [attack, strength] = [
      { name: "Attack", xp: 10 },
      { name: "Strength", xp: 0 },
    ];
    assert.deepStrictEqual(xpListOf([attack, strength]).slice(0, 4), [
      10,
      -1,
      -1,
      null,
    ]);
    assert.deepStrictEqual(knownSkillsOf(xpListOf([strength, attack])), [
      attack,
      strength,
    ]);
    assert.deepStrictEqual(knownSkillsOf([10]), [attack]);
    assert.deepStrictEqual(knownSkillsOf(null), []);
    // Nobody else has to know.
    assert.deepStrictEqual(skillsOf(xpListOf([attack, strength])), [attack]);
  });

  it("lists quests by id", () => {
    assert.deepStrictEqual(questsOf({ started: [3], finished: [5, 1] }), [
      { id: 1, state: 2 },
      { id: 3, state: 1 },
      { id: 5, state: 2 },
    ]);
  });

  it("lists diaries by area and tier", () => {
    assert.deepStrictEqual(diaryTiersOf({ tiers: [110, 3], counts: [7, 9] }), [
      { areaId: 0, tier: 3, completedCount: 9 },
      { areaId: 11, tier: 0, completedCount: 7 },
    ]);
  });

  it("lists items with their own quantity and day", () => {
    assert.deepStrictEqual(
      itemsOf({ ids: [4, 2], quantities: [1, 6], loggedAt: ["a", "b"] }),
      [
        { id: 4, quantity: 1, createdAt: "a" },
        { id: 2, quantity: 6, createdAt: "b" },
      ],
    );
  });
});
