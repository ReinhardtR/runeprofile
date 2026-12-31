import type { DayRange } from "./days.ts";
import type { Progress } from "./progress.ts";
import type { ProgressSearch } from "./search.ts";

/** A year is 52 whole weeks, as the graph then has a bar for each. */
export const PERIODS = {
  week: { label: "7 days", days: 7 },
  month: { label: "30 days", days: 30 },
  year: { label: "Year", days: 364 },
  all: { label: "All time", days: null },
} as const;
export type PeriodKind = keyof typeof PERIODS;

export const kindOf = ({ period }: ProgressSearch): PeriodKind =>
  period ?? "month";

/** `stepsBack` periods before the one that ends today. */
export const periodOf = (
  { today, firstDay }: Pick<Progress, "today" | "firstDay">,
  kind: PeriodKind,
  stepsBack: number,
): DayRange => {
  const { days } = PERIODS[kind];
  if (days === null) return { from: firstDay, to: today };
  const to = today - days * stepsBack;
  return { from: to - days + 1, to };
};

/** How many periods back a day is. */
export const stepsBackTo = (
  { today }: Pick<Progress, "today">,
  kind: PeriodKind,
  day: number,
) => Math.floor((today - day) / (PERIODS[kind].days ?? Infinity));
