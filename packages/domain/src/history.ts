import {
  METRIC_NAMES,
  type MetricTotals,
  isBossMetric,
} from "@runeprofile/runescape/history-metrics";

import type { HistoryMonth } from "./gains.ts";

/**
 * The month after adding what changed on a day that is over, or null when there
 * is nothing to add. A new month starts with everything known before it, as day
 * 0. Days can only be added at the end.
 */
export const monthWithDay = (
  /** The last month there is. */
  last: HistoryMonth | null,
  { day, totals }: { readonly day: string; readonly totals: MetricTotals },
): HistoryMonth | null => {
  const month = `${day.slice(0, 7)}-01`;
  const dayOfMonth = Number(day.slice(8));
  const isSameMonth = last?.month === month;
  if (last && last.month > month) return null;
  if (last && isSameMonth && (last.days.at(-1) ?? 0) >= dayOfMonth) return null;

  const known = new Map(
    last?.metrics.map((metric, i) => [metric, last.totals[i] ?? 0]),
  );
  const changed = [...totals].filter(
    ([metric, total]) => known.get(metric) !== total,
  );
  if (changed.length === 0) return null;

  const start =
    last && isSameMonth
      ? last
      : {
          days: [...known].map(() => 0),
          metrics: [...known.keys()],
          totals: [...known.values()],
        };
  return {
    month,
    days: [...start.days, ...changed.map(() => dayOfMonth)],
    metrics: [...start.metrics, ...changed.map(([metric]) => metric)],
    totals: [...start.totals, ...changed.map(([, total]) => total)],
  };
};

/** What was known of a month at the end of a day in it, or after it. */
export const monthUntil = (month: HistoryMonth, day: string): HistoryMonth => {
  const isOver = month.month < `${day.slice(0, 7)}-01`;
  const isKept = (_: unknown, i: number) =>
    isOver || (month.days[i] ?? 0) <= Number(day.slice(8));
  return {
    month: month.month,
    days: month.days.filter(isKept),
    metrics: month.metrics.filter(isKept),
    totals: month.totals.filter(isKept),
  };
};

/** What a player had at the end of a month. */
export const totalsAfter = ({ metrics, totals }: HistoryMonth) => {
  const known = [
    ...new Map(metrics.map((metric, i) => [metric, totals[i] ?? 0])),
  ].flatMap(([metric, total]) => {
    const name = METRIC_NAMES.get(metric);
    return name === undefined ? [] : [{ name, total, metric }];
  });
  return {
    skills: known
      .filter(({ metric }) => !isBossMetric(metric))
      .map(({ name, total }) => ({ name, xp: total })),
    /** By their name on the hiscores. */
    killCounts: Object.fromEntries(
      known
        .filter(({ metric }) => isBossMetric(metric))
        .map(({ name, total }) => [name, total]),
    ),
  };
};
