import type { MetricTotals } from "@runeprofile/runescape/history-metrics";

import type { HistoryMonth } from "./gains.ts";

/**
 * The month after adding what changed on a day that is over, or null when there
 * is nothing to add. A new month starts with everything known before it, as day
 * 0. Days can only be added at the end.
 */
export const withDay = (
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
