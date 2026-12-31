import { assert, describe, it } from "@effect/vitest";

import { SKILLS } from "@runeprofile/runescape/skills";

import {
  hasAllSkills,
  judge,
  minutesAfterMiss,
  waitAfter,
} from "./hiscore-checks.ts";
import type { Numbers } from "./progress.ts";

const listOf = (xp: Numbers) =>
  Object.entries(xp).map(([name, xp]) => ({ name, xp }));

/** Without a rank in the other skills. */
const answer = (xp: Numbers, kills: Numbers = {}) => ({
  skills: ["Overall", ...SKILLS].map((name) => ({ name, xp: xp[name] ?? -1 })),
  activities: Object.entries(kills).map(([name, score]) => ({ name, score })),
});

describe("the numbers on the hiscores", () => {
  it("give what went up, and leave out what isn't ranked", () => {
    assert.deepStrictEqual(
      judge(
        answer(
          { Overall: 900, Attack: 500, Mining: 100, Sailing: 80 },
          { Zulrah: 50, Vorkath: -1 },
        ),
        listOf({ Attack: 400, Mining: 100, Cooking: 70 }),
        24,
      ),
      {
        result: "theirs",
        skills: [
          { id: "Attack", from: 400, to: 500 },
          { id: "Sailing", from: 0, to: 80 },
        ],
        killCounts: { Zulrah: 50 },
      },
    );
  });

  it("are someone else's with less XP in one skill", () => {
    assert.deepStrictEqual(
      judge(
        answer({ Attack: 5_000_000, Mining: 99 }),
        listOf({ Attack: 400, Mining: 100 }),
        24,
      ),
      { result: "less_xp" },
    );
  });

  it("are someone else's without a rank for a lot of XP", () => {
    const resultWith = (Mining: number) =>
      judge(
        answer({ Attack: 14_000_000 }),
        listOf({ Attack: 13_000_000, Mining }),
        24,
      ).result;
    assert.strictEqual(resultWith(5_000_000), "less_xp");
    assert.strictEqual(resultWith(800), "theirs");
  });

  it("are someone else's with more XP than anyone gets in that time", () => {
    const resultOf = (Attack: number, hours: number) =>
      judge(answer({ Attack }), listOf({ Attack: 1 }), hours).result;
    assert.strictEqual(resultOf(40_000_000, 24), "theirs");
    assert.strictEqual(resultOf(60_000_000, 24), "too_much_xp");
    assert.strictEqual(resultOf(60_000_000, 24 * 30), "theirs");
    // Also in skills they didn't have.
    assert.strictEqual(
      judge(
        answer({ Attack: 1, Mining: 30_000_000, Cooking: 30_000_000 }),
        listOf({ Attack: 1 }),
        24,
      ).result,
      "too_much_xp",
    );
  });

  it("say nothing when a skill isn't among them", () => {
    const { skills, activities } = answer({ Attack: 500 });
    assert.isTrue(hasAllSkills({ skills, activities }));
    assert.isFalse(hasAllSkills({ skills: skills.slice(0, -1), activities }));
  });
});

describe("the wait for the next check", () => {
  it("is a week, and longer the longer nothing happens", () => {
    assert.strictEqual(waitAfter({ seen: 10, checked: null }), 7);
    assert.strictEqual(waitAfter({ seen: 17, checked: 7 }), 14);
    assert.strictEqual(waitAfter({ seen: 29, checked: 14 }), 28);
    assert.strictEqual(waitAfter({ seen: 30, checked: 20 }), 30);
  });

  it("isn't longer after more checks in a week", () => {
    assert.strictEqual(waitAfter({ seen: 10, checked: 1 }), 7);
  });

  it("is a month after a month, and has no end after three", () => {
    assert.strictEqual(waitAfter({ seen: 40, checked: null }), 30);
    assert.isNull(waitAfter({ seen: 91, checked: 30 }));
  });
});

it("gives a player who isn't found four more tries", () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5].map(minutesAfterMiss), [
    1,
    2,
    4,
    8,
    null,
  ]);
});
