import { Number } from "effect";

import { getLevelFromXP } from "@runeprofile/runescape/xp";

import type { DayRange } from "./days.ts";

type Gain = readonly [day: number, amount: number];

/** A number that goes up over time: XP, kills or collection log slots. */
export interface Series {
  readonly id: string;
  readonly label: string;
  readonly kind: "xp" | "kills" | "log";
  /** What it is now. */
  readonly total: number;
  /** Oldest first. */
  readonly gains: ReadonlyArray<Gain>;
  /** What showed up in the total but was there before we saw it. */
  readonly backlog: ReadonlyArray<Gain>;
  /** The first day with known gains. Null when nothing is known yet. */
  readonly since: number | null;
  /** The most it can be. */
  readonly max?: number;
}

/** Id of the line for everything together. No skill or boss is called this. */
export const ALL = "all";

export const addUp = (
  series: ReadonlyArray<Series>,
  options: Pick<Series, "label" | "kind" | "since">,
): Series => {
  const byDay = new Map<number, number>();
  for (const [day, amount] of series.flatMap(({ gains }) => gains)) {
    byDay.set(day, (byDay.get(day) ?? 0) + amount);
  }
  return {
    ...options,
    id: ALL,
    total: Number.sumAll(series.map(({ total }) => total)),
    gains: [...byDay].sort(([a], [b]) => a - b),
    backlog: [],
  };
};

const sum = (gains: ReadonlyArray<Gain>, { from, to }: DayRange) =>
  gains.reduce(
    (total, [day, amount]) =>
      day >= from && day <= to ? total + amount : total,
    0,
  );

export const gainIn = (series: Series, range: DayRange) =>
  sum(series.gains, range);

export const backlogIn = (series: Series, range: DayRange) =>
  sum(series.backlog, range);

/** What the total was at the end of a day. */
export const totalAt = (series: Series, day: number) => {
  const later = { from: day + 1, to: Infinity };
  return series.total - gainIn(series, later) - backlogIn(series, later);
};

/** False when a range ends before we knew anything. */
export const isKnown = (series: Series, range: DayRange) =>
  series.since !== null && range.to >= series.since;

export const levelsIn = (skill: Series, { from, to }: DayRange) => ({
  before: getLevelFromXP(totalAt(skill, from - 1)),
  after: getLevelFromXP(totalAt(skill, to)),
});

export const summaryOf = (series: Series, range: DayRange) => {
  const from = Math.max(range.from, series.since ?? range.from);
  const gains = series.gains.filter(([day]) => day >= from && day <= range.to);
  const days = Math.max(1, range.to - from + 1);
  const gain = Number.sumAll(gains.map(([, amount]) => amount));
  return {
    total: totalAt(series, range.to),
    gain,
    days,
    perDay: gain / days,
    activeDays: gains.length,
    best: gains.reduce<Gain | undefined>(
      (best, next) => (best && best[1] >= next[1] ? best : next),
      undefined,
    ),
  };
};

/** The series with gains in a range, most first. */
export const topOf = (series: ReadonlyArray<Series>, range: DayRange) =>
  series
    .map((series) => ({ series, gain: gainIn(series, range) }))
    .filter(({ gain }) => gain > 0)
    .sort((a, b) => b.gain - a.gain);
