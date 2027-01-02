import { assert, describe, it } from "@effect/vitest";
import { DateTime, Duration } from "effect";

import { SKILLS } from "@runeprofile/runescape/skills";

import {
  hasAllSkills,
  judgeEntry,
  minutesAfterMiss,
  nextCheckAfter,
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
      judgeEntry(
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
        // We never heard of Sailing.
        gained: [{ id: "Attack", from: 400, to: 500 }],
        killCounts: { Zulrah: 50 },
      },
    );
  });

  it("are someone else's with less XP in one skill", () => {
    assert.deepStrictEqual(
      judgeEntry(
        answer({ Attack: 5_000_000, Mining: 99 }),
        listOf({ Attack: 400, Mining: 100 }),
        24,
      ),
      { result: "less_xp" },
    );
  });

  it("are someone else's without a rank for a lot of XP", () => {
    const resultWith = (Mining: number) =>
      judgeEntry(
        answer({ Attack: 14_000_000 }),
        listOf({ Attack: 13_000_000, Mining }),
        24,
      ).result;
    assert.strictEqual(resultWith(5_000_000), "less_xp");
    assert.strictEqual(resultWith(800), "theirs");
  });

  it("are someone else's with more XP than anyone gets in that time", () => {
    const resultOf = (Attack: number, hours: number) =>
      judgeEntry(answer({ Attack }), listOf({ Attack: 1 }), hours).result;
    assert.strictEqual(resultOf(40_000_000, 24), "theirs");
    assert.strictEqual(resultOf(60_000_000, 24), "too_much_xp");
    assert.strictEqual(resultOf(60_000_000, 24 * 30), "theirs");
    // Also in skills that they had nothing in.
    const resultWith = (Attack: number, saved: Numbers) =>
      judgeEntry(
        answer({ Attack, Mining: 30_000_000, Cooking: 30_000_000 }),
        listOf(saved),
        24,
      ).result;
    const zeros = { Mining: 0, Cooking: 0 };
    assert.strictEqual(resultWith(1, { Attack: 1, ...zeros }), "too_much_xp");
    // But not in ones we never heard of.
    assert.strictEqual(resultWith(1, { Attack: 1 }), "theirs");
    assert.strictEqual(resultWith(200_000_000, {}), "theirs");
  });

  it("say nothing when a skill isn't among them", () => {
    const { skills, activities } = answer({ Attack: 500 });
    assert.isTrue(hasAllSkills({ skills, activities }));
    assert.isFalse(hasAllSkills({ skills: skills.slice(0, -1), activities }));
  });
});

describe("the next check", () => {
  const day = (days: number) =>
    DateTime.makeUnsafe(Date.UTC(2026, 0, 1) + days * 86_400_000);
  const daysOf = (turn: DateTime.Utc | null) =>
    turn && Duration.toDays(DateTime.distance(day(0), turn));

  /** All turns of someone who synced on day 0. */
  const turnsFrom = (first: number, gainedOn: number | null = null) => {
    const turns = [first];
    for (;;) {
      const now = turns.at(-1) ?? first;
      const hasGained = gainedOn !== null && now >= gainedOn;
      const next = daysOf(
        nextCheckAfter(day(now), {
          synced: day(0),
          gained: hasGained ? day(gainedOn) : null,
        }),
      );
      if (next === null) return turns;
      turns.push(next);
    }
  };

  it("comes later the longer nothing happens, up to a month", () => {
    assert.deepStrictEqual(turnsFrom(7), [7, 14, 28, 58, 88]);
    assert.deepStrictEqual(turnsFrom(10), [10, 17, 31, 61]);
  });

  it("is never more than 90 days after we saw them", () => {
    for (const first of [7, 8, 9.5, 11, 13, 60, 89]) {
      assert.isAtMost(turnsFrom(first).at(-1) ?? 0, 90);
    }
    assert.deepStrictEqual(turnsFrom(200), [200]);
  });

  it("is a week after a gain, and later again from there", () => {
    assert.deepStrictEqual(turnsFrom(200, 200), [200, 207, 221, 251, 281]);
  });

  it("isn't later after more checks before it", () => {
    assert.deepStrictEqual(turnsFrom(2), [2, 9, 16, 30, 60, 90]);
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
