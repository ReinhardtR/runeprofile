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
export type DayRange = { from: number; to: number };

const toDate = (day: number) => new Date(day * DAY);

export const getWeekday = (day: number) => toDate(day).getUTCDay();
export const getDayOfMonth = (day: number) => toDate(day).getUTCDate();
export const getMonthName = (day: number) =>
  MONTHS[toDate(day).getUTCMonth()]!.slice(0, 3);
export const getYear = (day: number) => `${toDate(day).getUTCFullYear()}`;
export const getWeekdayName = (day: number) => WEEKDAYS[getWeekday(day)]!;

/** 28 Dec */
export const formatDay = (day: number) =>
  `${getDayOfMonth(day)} ${getMonthName(day)}`;

/** 28 Dec 2026 */
export const formatFullDay = (day: number) =>
  `${formatDay(day)} ${getYear(day)}`;

/** 28 December 2026 */
export const formatLongDay = (day: number) =>
  `${getDayOfMonth(day)} ${formatMonth(day)}`;

/** December 2026 */
export const formatMonth = (day: number) =>
  `${MONTHS[toDate(day).getUTCMonth()]} ${getYear(day)}`;

/** Mon 28 Dec 2026, or 22 Dec – 28 Dec 2026 */
export const formatFullRange = ({ from, to }: DayRange) =>
  from === to
    ? `${getWeekdayName(from)} ${formatFullDay(from)}`
    : `${formatDay(from)} – ${formatFullDay(to)}`;

/** Mon 28 Dec, or 22 – 28 Dec */
export function formatRange({ from, to }: DayRange) {
  if (from === to) return `${getWeekdayName(from)} ${formatDay(from)}`;
  const isOneMonth = to - from < 31 && getMonthName(from) === getMonthName(to);
  return `${isOneMonth ? getDayOfMonth(from) : formatDay(from)} – ${formatDay(to)}`;
}

const withOneDecimal = (value: number) => value.toFixed(1).replace(/\.0$/, "");

/** 9,512, 48K or 1.2M */
export function formatAmount(value: number) {
  if (value >= 999_950_000) return `${withOneDecimal(value / 1e9)}B`;
  if (value >= 999_500) return `${withOneDecimal(value / 1e6)}M`;
  if (value >= 1e4) return `${Math.round(value / 1e3)}K`;
  return formatNumber(value);
}

export const formatNumber = (value: number) =>
  Math.round(value).toLocaleString("en-US");

/** Small averages would all round to the same number. */
export const formatAverage = (value: number) =>
  value < 10 ? withOneDecimal(value) : formatAmount(value);

/** "3 levels" */
export const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

/** How long something takes, or nothing when that is too far away to say. */
export function formatDuration(days: number) {
  if (days < 1.5) return "about a day";
  if (days < 21) return `${Math.round(days)} days`;
  if (days < 70) return `${Math.round(days / 7)} weeks`;
  if (days < 700) return `${Math.round(days / 30)} months`;
  return undefined;
}
