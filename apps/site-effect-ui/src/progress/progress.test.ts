import { assert, describe, it } from "@effect/vitest";

import type { Progress as ProgressData } from "@runeprofile/contract/site/profiles";

import { dayLabels, pickApart, roundUp, splitRange } from "./chart-shape.ts";
import { formatFullRange, formatRange } from "./days.ts";
import { emptyText } from "./graph.ts";
import { periodOf, stepsBackTo } from "./periods.ts";
import { lateGainIn, nextLevelOf, progressOf } from "./progress.ts";
import { gainIn, isKnown, summaryOf, totalAt } from "./series.ts";
import { milestonesIn } from "./xp-view.ts";

/** 1 Jan 2026 */
const JANUARY = 20_454;

const example: ProgressData = {
  username: "Example",
  accountType: { id: 0, key: "normal", name: "Normal" },
  perks: null,
  updatedAt: "2026-01-31 10:00:00",
  today: JANUARY + 30,
  trackedSince: JANUARY,
  skills: [
    {
      name: "Attack",
      total: 100_000,
      gains: [
        [JANUARY + 2, 10_000],
        [JANUARY + 30, 20_000],
      ],
    },
    { name: "Mining", total: 5_000, gains: [[JANUARY + 2, 5_000]] },
  ],
  bosses: [],
  collectionLog: [
    { day: JANUARY - 10, isOld: true, itemIds: [13262, 25624] },
    { day: JANUARY + 5, isOld: false, itemIds: [7979] },
  ],
  events: [],
};
const withEvents = (events: ProgressData["events"]) =>
  progressOf({ ...example, events }).events;

describe("progress", () => {
  const progress = progressOf(example);
  const month = periodOf(progress, "month", 0);

  it("adds up every skill", () => {
    assert.strictEqual(progress.xp.total, 105_000);
    assert.deepStrictEqual(progress.xp.gains, [
      [JANUARY + 2, 15_000],
      [JANUARY + 30, 20_000],
    ]);
  });

  it("knows the total of any day", () => {
    assert.strictEqual(totalAt(progress.xp, JANUARY + 1), 70_000);
    assert.strictEqual(totalAt(progress.xp, JANUARY + 2), 85_000);
    assert.strictEqual(gainIn(progress.xp, month), 35_000);
  });

  it("only counts the days it knows in an average", () => {
    const { days, perDay, best } = summaryOf(progress.xp, {
      from: JANUARY - 100,
      to: JANUARY + 2,
    });
    assert.strictEqual(days, 2);
    assert.strictEqual(perDay, 7_500);
    assert.deepStrictEqual(best, [JANUARY + 2, 15_000]);
  });

  it("knows nothing of the first day itself", () => {
    const upTo = (to: number) => ({ from: 0, to });
    assert.isFalse(isKnown(progress.xp, upTo(JANUARY)));
    assert.isTrue(isKnown(progress.xp, upTo(JANUARY + 1)));
  });

  it("keeps what was logged before we looked apart", () => {
    const { all, sections, newSlots } = progress.log;
    assert.strictEqual(all.total, 3);
    assert.deepStrictEqual(all.gains, [[JANUARY + 5, 1]]);
    assert.deepStrictEqual(all.backlog, [[JANUARY - 10, 2]]);
    assert.strictEqual(sections[0]?.total, 3);
    assert.deepStrictEqual(
      newSlots.map(({ itemId }) => itemId),
      [7979],
    );
  });

  it("tells when a gain can be from a long time", () => {
    assert.deepStrictEqual(lateGainIn(progress, month), {
      day: JANUARY + 30,
      before: JANUARY + 2,
    });
    assert.isUndefined(
      lateGainIn(progress, { from: JANUARY, to: JANUARY + 20 }),
    );
  });

  it("says how far the next level is, without a pace it can't trust", () => {
    const [attack] = progress.skills;
    assert.isDefined(attack);
    const next = nextLevelOf(attack, progress, month);
    assert.strictEqual(next?.level, 50);
    assert.match(next?.text ?? "", /XP to go$/);
  });

  it("says when something last came in", () => {
    const { from, to } = { from: JANUARY + 10, to: JANUARY + 20 };
    assert.strictEqual(
      emptyText(progress, progress.xp, { from, to }),
      "No XP gained in these days. The last before was on 3 Jan 2026.",
    );
    assert.strictEqual(
      emptyText(progress, progress.xp, { from: 0, to: JANUARY }),
      "XP and kills are only tracked since 1 January 2026.",
    );
  });
});

describe("events", () => {
  const day = JANUARY;

  it("shows a pet that is also a valuable drop once", () => {
    const events = withEvents([
      { type: "valuable_drop", data: { itemId: 11995, value: 5e6 }, day },
      { type: "pet_obtained", data: { itemId: 11995, count: 1 }, day },
    ]);
    assert.lengthOf(events, 1);
    assert.strictEqual(events[0]?.value, 5e6);
    assert.match(events[0]?.text ?? "", /\(new pet\)$/);
  });

  it("keeps the same drop twice", () => {
    const drop = {
      type: "valuable_drop",
      data: { itemId: 4151, value: 1e6 },
      day,
    } as const;
    assert.lengthOf(withEvents([drop, drop]), 2);
  });

  it("only lists the highest level of a skill", () => {
    const level = (name: string, level: number) =>
      ({ type: "level_up", data: { name, level }, day }) as const;
    const events = withEvents([
      level("Attack", 71),
      level("Attack", 70),
      level("Mining", 99),
    ]);
    assert.deepStrictEqual(
      milestonesIn(events, { from: day, to: day }).map(({ text }) => text),
      ["Level 99 Mining", "Level 71 Attack"],
    );
  });
});

describe("periods", () => {
  const progress = progressOf(example);

  it("lie next to each other", () => {
    const now = periodOf(progress, "week", 0);
    const before = periodOf(progress, "week", 1);
    assert.strictEqual(now.to, example.today);
    assert.strictEqual(before.to, now.from - 1);
    assert.strictEqual(stepsBackTo(progress, "week", before.to), 1);
    assert.strictEqual(stepsBackTo(progress, "all", before.to), 0);
  });

  it("have short names", () => {
    const [from, to] = [JANUARY + 3, JANUARY + 9];
    assert.strictEqual(formatRange({ from, to }), "4 – 10 Jan");
    assert.strictEqual(formatRange({ from: from - 5, to }), "30 Dec – 10 Jan");
    assert.strictEqual(formatFullRange({ from, to: from }), "Sun 4 Jan 2026");
  });
});

describe("the graph", () => {
  it.each([
    [30, 30],
    [364, 52],
    [1000, 36],
  ])("draws %d days as %d bars", (days, bars) => {
    const ranges = splitRange({ from: 1, to: days });
    assert.lengthOf(ranges, bars);
    assert.strictEqual(ranges[0]?.from, 1);
    assert.strictEqual(ranges.at(-1)?.to, days);
  });

  it("keeps the heaviest of what is too close", () => {
    const marks = [
      { x: 0, weight: 1 },
      { x: 5, weight: 9 },
      { x: 50, weight: 2 },
    ];
    assert.deepStrictEqual(pickApart(marks, 10), [marks[1], marks[2]]);
  });

  it.each([
    [1, 1],
    [12, 20],
    [966_000, 1_000_000],
  ])("ends the axis for %d at %d", (value, top) => {
    assert.strictEqual(roundUp(value), top);
  });

  it("names the year at every January", () => {
    const range = { from: JANUARY - 40, to: JANUARY + 70 };
    const labels = dayLabels(range, (day) => (day - range.from) * 10, 1110);
    assert.deepStrictEqual(
      labels.map(({ text }) => text),
      ["Dec", "2026", "Feb", "Mar"],
    );
  });
});
