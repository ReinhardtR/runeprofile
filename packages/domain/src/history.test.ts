import { assert, describe, it } from "@effect/vitest";

import type { HistoryMonth } from "./gains.ts";
import { monthUntil, monthWithDay, totalsAfter } from "./history.ts";

const [ATTACK, MINING, ZULRAH] = [1, 3, 173];

/** The months after recording these days. */
const record = (
  ...days: ReadonlyArray<
    readonly [day: string, totals: { readonly [metric: number]: number }]
  >
) => {
  const months: Array<HistoryMonth> = [];
  for (const [day, totals] of days) {
    const next = monthWithDay(months.at(-1) ?? null, {
      day,
      totals: new Map(
        Object.entries(totals).map(([metric, total]) => [
          Number(metric),
          total,
        ]),
      ),
    });
    if (next === null) continue;
    if (next.month === months.at(-1)?.month) months.pop();
    months.push(next);
  }
  return months;
};

describe("history", () => {
  it("keeps only what changed on each day", () => {
    assert.deepStrictEqual(
      record(
        ["2026-12-03", { [ATTACK]: 100, [MINING]: 50 }],
        ["2026-12-05", { [ATTACK]: 180, [MINING]: 50 }],
        ["2026-12-06", { [ATTACK]: 180, [MINING]: 50, [ZULRAH]: 1 }],
      ),
      [
        {
          month: "2026-12-01",
          days: [3, 3, 5, 6],
          metrics: [ATTACK, MINING, ATTACK, ZULRAH],
          totals: [100, 50, 180, 1],
        },
      ],
    );
  });

  it("begins a month with everything known before it", () => {
    const [, december] = record(
      ["2026-10-30", { [ATTACK]: 100, [MINING]: 50 }],
      ["2026-10-31", { [ATTACK]: 120, [MINING]: 50 }],
      ["2026-12-02", { [ATTACK]: 150, [MINING]: 50 }],
    );
    assert.deepStrictEqual(december, {
      month: "2026-12-01",
      days: [0, 0, 2],
      metrics: [ATTACK, MINING, ATTACK],
      totals: [120, 50, 150],
    });
  });

  it("isn't longer after a day without changes", () => {
    assert.lengthOf(
      record(
        ["2026-11-30", { [ATTACK]: 100 }],
        ["2026-12-01", { [ATTACK]: 100 }],
        ["2026-12-01", {}],
      ),
      1,
    );
  });

  it("doesn't change the past", () => {
    const days = [
      ["2026-11-20", { [ATTACK]: 90 }],
      ["2026-12-05", { [ATTACK]: 100 }],
    ] as const;
    assert.deepStrictEqual(
      record(
        ...days,
        ["2026-12-05", { [ATTACK]: 130 }],
        ["2026-12-04", { [ATTACK]: 70 }],
        ["2026-10-25", { [ATTACK]: 70 }],
      ),
      record(...days),
    );
  });

  it("tells what someone had on a day", () => {
    const [november, december] = record(
      ["2026-11-20", { [ATTACK]: 90 }],
      ["2026-12-03", { [ATTACK]: 100, [ZULRAH]: 5 }],
      ["2026-12-05", { [ATTACK]: 180, [ZULRAH]: 9 }],
    );
    assert(november && december);
    const on = (day: string) => totalsAfter(monthUntil(december, day));
    assert.deepStrictEqual(on("2026-12-02"), {
      skills: [{ name: "Attack", xp: 90 }],
      killCounts: {},
    });
    assert.deepStrictEqual(on("2026-12-04"), {
      skills: [{ name: "Attack", xp: 100 }],
      killCounts: { Zulrah: 5 },
    });
    assert.deepStrictEqual(monthUntil(december, "2027-01-01"), december);
    assert.deepStrictEqual(monthUntil(november, "2026-12-01"), november);
  });
});
