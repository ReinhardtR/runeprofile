import {
  METRIC_NAMES,
  MetricTotals,
  isBossMetric,
} from "@runeprofile/runescape";

const DAY = 86_400_000;

/** Days since 1970, in UTC. Takes a date, or a timestamp from the database. */
export const toDayNumber = (date: string) =>
  Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / DAY;

/** How much was gained on a day. Days without gains are left out. */
export type Gain = [day: number, amount: number];

export type MetricProgress = {
  name: string;
  total: number;
  gains: Gain[];
};

/**
 * Bosses we see for the first time are mostly not new to the player: we just
 * hadn't heard their kill counts yet. Those come in together, or are high. Only
 * a few low ones are taken as kills made since the last time. When many come in
 * together, high jumps of other bosses are old kills as well.
 */
const MAX_NEW_BOSSES = 3;
const MAX_NEW_KILLS = 50;

type Month = {
  /** The first day of it. */
  month: string;
  days: number[];
  metrics: number[];
  totals: number[];
};

/** Turns the totals we keep into what was gained each day. */
export function getGains(
  /** Oldest first. */
  months: Month[],
  current: { day: string; totals: MetricTotals },
) {
  const known: MetricTotals = new Map();
  const gains = new Map<number, Gain[]>();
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
      const list = gains.get(metric);
      if (!list) gains.set(metric, [[day, gain]]);
      else if (list.at(-1)![0] === day) list.at(-1)![1] += gain;
      else list.push([day, gain]);
    }
  }

  const list = (isBoss: boolean): MetricProgress[] =>
    [...METRIC_NAMES]
      .filter(
        ([metric]) => isBossMetric(metric) === isBoss && known.has(metric),
      )
      .map(([metric, name]) => ({
        name,
        total: known.get(metric)!,
        gains: gains.get(metric) ?? [],
      }));

  return { trackedSince, skills: list(false), bosses: list(true) };
}

/** What changed on each day, oldest first. */
function listChanges(
  months: Month[],
  current: { day: string; totals: MetricTotals },
) {
  const changes = new Map<number, MetricTotals>();
  months.forEach(({ month, days, metrics, totals }, monthIndex) => {
    days.forEach((dayOfMonth, i) => {
      // Day 0 repeats what was already known before this month.
      if (dayOfMonth === 0 && monthIndex > 0) return;
      const day = toDayNumber(month) - 1 + dayOfMonth;
      if (!changes.has(day)) changes.set(day, new Map());
      changes.get(day)!.set(metrics[i]!, totals[i]!);
    });
  });
  const last = [...changes.keys()].at(-1) ?? -Infinity;
  return [
    ...changes,
    [Math.max(last, toDayNumber(current.day)), current.totals] as const,
  ];
}
