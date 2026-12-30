import { describe, expect, test } from "vitest";

import { SKILLS } from "@runeprofile/runescape";

import { judgeHiscores } from "~/lib/hiscores/judge";
import { getMissRetryMinutes, getWaitDays } from "~/lib/hiscores/schedule";

const answer = (
  xp: Record<string, number>,
  kc: Record<string, number> = {},
) => ({
  skills: ["Overall", ...SKILLS].map((name, id) => ({
    id,
    name,
    rank: 1,
    level: 1,
    xp: xp[name] ?? -1,
  })),
  activities: Object.entries(kc).map(([name, score], id) => ({
    id,
    name,
    rank: 1,
    score,
  })),
});
const stored = (xp: Record<string, number>) =>
  Object.entries(xp).map(([name, xp]) => ({ name, xp }));

describe("judgeHiscores", () => {
  test("gives what went up, and leaves out what isn't ranked", () => {
    expect(
      judgeHiscores(
        answer(
          { Overall: 900, Attack: 500, Mining: 100, Sailing: 80 },
          { Zulrah: 50, Vorkath: -1 },
        ),
        stored({ Attack: 400, Mining: 100, Cooking: 70 }),
        24,
      ),
    ).toEqual({
      result: "theirs",
      skills: [
        { name: "Attack", xp: 500 },
        { name: "Sailing", xp: 80 },
      ],
      killCounts: { Zulrah: 50 },
    });
  });

  test("less XP in one skill means it's someone else", () => {
    expect(
      judgeHiscores(
        answer({ Attack: 5_000_000, Mining: 99 }),
        stored({ Attack: 400, Mining: 100 }),
        24,
      ),
    ).toEqual({ result: "less_xp" });
  });

  test("no rank in a skill they have a lot of XP in is someone else too", () => {
    const judge = (Mining: number) =>
      judgeHiscores(
        answer({ Attack: 14_000_000 }),
        stored({ Attack: 13_000_000, Mining }),
        24,
      ).result;
    expect(judge(5_000_000)).toBe("less_xp");
    expect(judge(800)).toBe("theirs");
  });

  test("more XP than anyone gets in that time isn't theirs either", () => {
    const judge = (xp: number, hours: number) =>
      judgeHiscores(answer({ Attack: xp }), stored({ Attack: 1 }), hours)
        .result;
    expect(judge(40_000_000, 24)).toBe("theirs");
    expect(judge(60_000_000, 24)).toBe("too_much_xp");
    expect(judge(60_000_000, 24 * 30)).toBe("theirs");
    // Also in skills they didn't have.
    expect(
      judgeHiscores(
        answer({ Attack: 1, Mining: 30_000_000, Cooking: 30_000_000 }),
        stored({ Attack: 1 }),
        24,
      ).result,
    ).toBe("too_much_xp");
  });
});

describe("getWaitDays", () => {
  const now = new Date("2026-12-30T12:00:00Z");
  const ago = (days: number) => now.getTime() - days * 86_400_000;
  const wait = (daysAway: number, checked: number | null, gained = false) =>
    getWaitDays(
      {
        lastSeenAt: ago(daysAway),
        knownAt: ago(checked ?? daysAway),
        isChecked: checked !== null,
      },
      gained,
      now,
    );

  test("weekly, and longer the longer nothing happens", () => {
    expect(wait(10, null)).toBe(7);
    expect(wait(17, 7)).toBe(14);
    expect(wait(29, 14)).toBe(28);
    expect(wait(30, 20)).toBe(30);
  });
  test("more checks in a week don't make it longer", () => {
    expect(wait(10, 1)).toBe(7);
  });
  test("monthly after a month, and never after three", () => {
    expect(wait(40, null)).toBe(30);
    expect(wait(91, 30)).toBeNull();
  });
  test("weekly again after a gain", () => {
    expect(wait(200, 30, true)).toBe(7);
  });
});

test("a player who isn't found gets four more tries", () => {
  expect([1, 2, 3, 4, 5].map(getMissRetryMinutes)).toEqual([1, 2, 4, 8, null]);
});
