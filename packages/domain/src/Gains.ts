import { DateTime } from "effect";

import {
  METRIC_NAMES,
  type MetricTotals,
  SKILL_METRICS,
  getMetricTotals,
  isBossMetric,
} from "@runeprofile/runescape/history-metrics";
import { getBossKillCounts } from "@runeprofile/runescape/kc-milestones";

const DAY = 86_400_000;

/** Days since 1970, in UTC. Takes a date, or a timestamp from the database. */
export const toDayNumber = (date: string) =>
  DateTime.makeUnsafe(`${date.slice(0, 10)}T00:00:00Z`).epochMilliseconds / DAY;

const UNKNOWN_XP = -1;

/** The XP and kill counts a player has now, and the day those are from. */
export const storedTotalsOf = (player: {
  readonly totalsDay: string | null;
  readonly updatedAt: string;
  /** By the number of the skill, from 1. Null when nothing is saved. */
  readonly xp: ReadonlyArray<number> | null;
  /** As the plugin names the bosses. */
  readonly killCounts: { readonly [boss: string]: number } | null;
  /** With those of the hiscores, by their name. */
  readonly highestKillCounts: { readonly [boss: string]: number } | null;
}): StoredTotals => ({
  day: player.totalsDay ?? player.updatedAt.slice(0, 10),
  totals: getMetricTotals({
    skills: Object.entries(SKILL_METRICS)
      .map(([name, number]) => ({
        name,
        xp: player.xp?.[number - 1] ?? UNKNOWN_XP,
      }))
      .filter(({ xp }) => xp !== UNKNOWN_XP),
    killCounts:
      player.highestKillCounts ?? getBossKillCounts(player.killCounts ?? {}),
  }),
});

/** How much was gained on a day. Days without gains are left out. */
export type Gain = readonly [day: number, amount: number];

export interface MetricProgress {
  readonly name: string;
  readonly total: number;
  readonly gains: ReadonlyArray<Gain>;
}

interface StoredTotals {
  readonly day: string;
  readonly totals: MetricTotals;
}

/**
 * Bosses we see for the first time are mostly not new to the player: we just
 * hadn't heard their kill counts yet. Those come in together, or are high. Only
 * a few low ones are taken as kills made since the last time. When many come in
 * together, high jumps of other bosses are old kills as well.
 */
const MAX_NEW_BOSSES = 3;
const MAX_NEW_KILLS = 50;

/** What changed in a month: on which day, which metric, and its new total. */
export interface HistoryMonth {
  /** The first day of it. */
  readonly month: string;
  readonly days: ReadonlyArray<number>;
  readonly metrics: ReadonlyArray<number>;
  readonly totals: ReadonlyArray<number>;
}

/** Turns the totals we keep into what was gained each day. */
export const gainsOf = (
  /** Oldest first. */
  months: ReadonlyArray<HistoryMonth>,
  current: StoredTotals,
) => {
  const known: MetricTotals = new Map();
  const gains = new Map<number, Map<number, number>>();
  let trackedSince: number | null = null;

  for (const [day, totals] of listChanges(months, current)) {
    if (totals.size === 0) continue;
    // The first totals are a player's whole past, not what they did that day.
    if (trackedSince === null) {
      trackedSince = day;
      totals.forEach((total, metric) => known.set(metric, total));
      continue;
    }

    const newBosses = [...totals.keys()].filter(
      (metric) => isBossMetric(metric) && !known.has(metric),
    );
    const areMany = newBosses.length > MAX_NEW_BOSSES;
    for (const [metric, total] of totals) {
      const isNew = !known.has(metric);
      const gain = total - (known.get(metric) ?? 0);
      known.set(metric, total);
      // Totals only go down when they are corrected.
      if (gain <= 0) continue;
      const areOldKills =
        isBossMetric(metric) &&
        ((isNew && areMany) || ((isNew || areMany) && gain > MAX_NEW_KILLS));
      if (areOldKills) continue;
      const days = gains.get(metric) ?? new Map<number, number>();
      gains.set(metric, days.set(day, (days.get(day) ?? 0) + gain));
    }
  }

  const list = (isBoss: boolean): ReadonlyArray<MetricProgress> =>
    [...METRIC_NAMES].flatMap(([metric, name]) => {
      const total = known.get(metric);
      return isBossMetric(metric) === isBoss && total !== undefined
        ? [{ name, total, gains: [...(gains.get(metric) ?? [])] }]
        : [];
    });

  return { trackedSince, skills: list(false), bosses: list(true) };
};

/** What changed on each day, oldest first. */
const listChanges = (
  months: ReadonlyArray<HistoryMonth>,
  current: StoredTotals,
) => {
  const changes = new Map<number, Map<number, number>>();
  months.forEach(({ month, days, metrics, totals }, monthIndex) => {
    metrics.forEach((metric, i) => {
      const dayOfMonth = days[i] ?? 0;
      // Day 0 repeats what was already known before this month.
      if (dayOfMonth === 0 && monthIndex > 0) return;
      const day = toDayNumber(month) - 1 + dayOfMonth;
      const totalsOfDay = changes.get(day) ?? new Map<number, number>();
      changes.set(day, totalsOfDay.set(metric, totals[i] ?? 0));
    });
  });
  const last = [...changes.keys()].at(-1) ?? -Infinity;
  return [
    ...changes,
    [Math.max(last, toDayNumber(current.day)), current.totals] as const,
  ];
};
