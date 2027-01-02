import { describe, expect, test } from "vitest";

import { gainsOf, storedTotalsOf, toDayNumber } from "./gains.ts";

const [ATTACK, MINING, ZULRAH, VORKATH] = [1, 3, 173, 169];
const day = toDayNumber;

/** Each change as [day of month, metric, total]. */
const month = (month: string, ...changes: [number, number, number][]) => ({
  month,
  days: changes.map(([day]) => day),
  metrics: changes.map(([, metric]) => metric),
  totals: changes.map(([, , total]) => total),
});
const now = (day: string, totals: { readonly [metric: number]: number }) => ({
  day,
  totals: new Map(
    Object.entries(totals).map(([metric, total]) => [Number(metric), total]),
  ),
});
const byName = (
  list: ReadonlyArray<{ readonly name: string; readonly gains: unknown }>,
) => Object.fromEntries(list.map(({ name, gains }) => [name, gains]));

test("the first totals are no gains", () => {
  expect(gainsOf([], now("2026-12-28", { [ATTACK]: 100 }))).toEqual({
    trackedSince: day("2026-12-28"),
    skills: [{ name: "Attack", total: 100, gains: [] }],
    bosses: [],
  });
  expect(gainsOf([], now("2026-12-28", {})).trackedSince).toBeNull();
});

test("adds up over months, and up to now", () => {
  const { trackedSince, skills } = gainsOf(
    [
      month("2026-10-01", [30, ATTACK, 100], [30, MINING, 50]),
      month(
        "2026-12-01",
        [0, ATTACK, 100],
        [0, MINING, 50],
        [2, ATTACK, 150],
        [5, ATTACK, 160],
        [5, MINING, 51],
      ),
    ],
    now("2026-12-06", { [ATTACK]: 200, [MINING]: 51 }),
  );
  expect(trackedSince).toBe(day("2026-10-30"));
  expect(skills).toEqual([
    {
      name: "Attack",
      total: 200,
      gains: [
        [day("2026-12-02"), 50],
        [day("2026-12-05"), 10],
        [day("2026-12-06"), 40],
      ],
    },
    { name: "Mining", total: 51, gains: [[day("2026-12-05"), 1]] },
  ]);
});

test("a skill trained for the first time counts from zero", () => {
  const { skills } = gainsOf(
    [month("2026-12-01", [1, ATTACK, 100])],
    now("2026-12-02", { [ATTACK]: 100, [MINING]: 35 }),
  );
  expect(byName(skills).Mining).toEqual([[day("2026-12-02"), 35]]);
});

test("a corrected total is no loss, and gains go on from there", () => {
  const { skills } = gainsOf(
    [month("2026-12-01", [1, ATTACK, 900], [2, ATTACK, 100])],
    now("2026-12-03", { [ATTACK]: 130 }),
  );
  expect(skills).toEqual([
    { name: "Attack", total: 130, gains: [[day("2026-12-03"), 30]] },
  ]);
});

test("never shows the same day twice", () => {
  const { skills } = gainsOf(
    [month("2026-12-01", [1, ATTACK, 100], [2, ATTACK, 110])],
    // Changed by us after that day was over.
    now("2026-12-01", { [ATTACK]: 115 }),
  );
  expect(skills[0]?.gains).toEqual([[day("2026-12-02"), 15]]);
});

describe("bosses we see for the first time", () => {
  const before = month("2026-12-01", [1, ATTACK, 100], [1, ZULRAH, 500]);
  const see = (kills: { readonly [metric: number]: number }) =>
    byName(gainsOf([before], now("2026-12-02", kills)).bosses);
  const today = day("2026-12-02");

  test("are new kills when there are few", () => {
    expect(see({ [ZULRAH]: 700, [VORKATH]: 12 })).toEqual({
      Vorkath: [[today, 12]],
      Zulrah: [[today, 200]],
    });
  });

  test("are old kills when there are a lot", () => {
    expect(see({ [ZULRAH]: 501, [VORKATH]: 1200 })).toEqual({
      Vorkath: [],
      Zulrah: [[today, 1]],
    });
  });

  test("are old kills when many come in, like high jumps then", () => {
    const many = { [VORKATH]: 1, 101: 2, 102: 3, 103: 4 };
    expect(see({ [ZULRAH]: 700, ...many }).Zulrah).toEqual([]);
    expect(see({ [ZULRAH]: 505, ...many })).toMatchObject({
      Vorkath: [],
      Zulrah: [[today, 5]],
    });
  });
});

describe("what is stored", () => {
  const player = {
    totalsDay: null,
    updatedAt: "2026-12-28 10:00:00",
    xp: [100, -1, 50],
    killCounts: { zulrah: 12 },
    highestKillCounts: null,
  };

  test("has the skills and bosses we know", () => {
    expect(storedTotalsOf(player)).toEqual({
      day: "2026-12-28",
      totals: new Map([
        [ATTACK, 100],
        [MINING, 50],
        [ZULRAH, 12],
      ]),
    });
  });

  test("is from the day it says, with the kills of the hiscores", () => {
    expect(
      storedTotalsOf({
        ...player,
        totalsDay: "2026-12-30",
        xp: null,
        highestKillCounts: { Zulrah: 20 },
      }),
    ).toEqual({ day: "2026-12-30", totals: new Map([[ZULRAH, 20]]) });
  });
});
