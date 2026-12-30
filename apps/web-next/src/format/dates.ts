import { DateTime, Duration, Option } from "effect";

/** The API leaves the time zone out of some dates. They are all UTC. */
const parse = (date: string) => {
  const hasZone = /Z$|[+-]\d\d:\d\d$/.test(date);
  return DateTime.make(hasZone ? date : `${date.replace(" ", "T")}Z`);
};

const formatWith = (format: (date: DateTime.Utc) => string) => (date: string) =>
  Option.match(parse(date), { onNone: () => "", onSome: format });

const part = (date: DateTime.Utc, options: Intl.DateTimeFormatOptions) =>
  DateTime.formatLocal(date, { locale: "en-US", ...options });

const day = (date: DateTime.Utc) =>
  `${part(date, { day: "numeric" })}. ${part(date, { month: "long" })} ${part(date, { year: "numeric" })}`;

const ago = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? "" : "s"} ago`;

export const formatDate = formatWith(day);

export const formatDatetime = formatWith(
  (date) =>
    `${day(date)}, ${part(date, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`,
);

/** Counts back within the last week. Before that, the date says more. */
export const formatRelativeTime = formatWith((date) => {
  const { days, hours, minutes } = Duration.parts(
    DateTime.distance(date, DateTime.nowUnsafe()),
  );
  if (days >= 7) return day(date);
  if (days > 0) return ago(days, "day");
  if (hours > 0) return ago(hours, "hr");
  if (minutes > 0) return ago(minutes, "min");
  return "just now";
});
