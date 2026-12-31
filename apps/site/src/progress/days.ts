import { DateTime, Schema } from "effect";

const DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** From one day to another, both included. Days are counted from 1970 in UTC. */
export const DayRange = Schema.Struct({ from: Schema.Int, to: Schema.Int });
export interface DayRange extends Schema.Schema.Type<typeof DayRange> {}

export const isWithin = (
  { day }: { readonly day: number },
  { from, to }: DayRange,
) => day >= from && day <= to;

export const isSameRange = (a: DayRange | null, b: DayRange) =>
  a?.from === b.from && a.to === b.to;

const partsOf = (day: number) =>
  DateTime.toPartsUtc(DateTime.makeUnsafe(day * DAY));
const longMonthName = (day: number) => MONTHS[partsOf(day).month - 1] ?? "";

export const weekdayOf = (day: number) => partsOf(day).weekDay;
export const dayOfMonth = (day: number) => partsOf(day).day;
export const monthName = (day: number) => longMonthName(day).slice(0, 3);
export const yearOf = (day: number) => `${partsOf(day).year}`;
export const weekdayName = (day: number) => WEEKDAYS[weekdayOf(day)] ?? "";

/** 28 Dec */
export const formatDay = (day: number) =>
  `${dayOfMonth(day)} ${monthName(day)}`;

/** 28 Dec 2026 */
export const formatFullDay = (day: number) =>
  `${formatDay(day)} ${yearOf(day)}`;

/** December 2026 */
export const formatMonth = (day: number) =>
  `${longMonthName(day)} ${yearOf(day)}`;

/** 28 December 2026 */
export const formatLongDay = (day: number) =>
  `${dayOfMonth(day)} ${formatMonth(day)}`;

/** Mon 28 Dec 2026, or 22 Dec – 28 Dec 2026 */
export const formatFullRange = ({ from, to }: DayRange) =>
  from === to
    ? `${weekdayName(from)} ${formatFullDay(from)}`
    : `${formatDay(from)} – ${formatFullDay(to)}`;

/** Mon 28 Dec, or 22 – 28 Dec */
export const formatRange = ({ from, to }: DayRange) => {
  if (from === to) return `${weekdayName(from)} ${formatDay(from)}`;
  const isOneMonth = to - from < 31 && monthName(from) === monthName(to);
  return `${isOneMonth ? dayOfMonth(from) : formatDay(from)} – ${formatDay(to)}`;
};

/** How long something takes, or nothing when that is too far away to say. */
export const formatDuration = (days: number) => {
  if (days < 1.5) return "about a day";
  if (days < 21) return `${Math.round(days)} days`;
  if (days < 70) return `${Math.round(days / 7)} weeks`;
  if (days < 700) return `${Math.round(days / 30)} months`;
  return undefined;
};
