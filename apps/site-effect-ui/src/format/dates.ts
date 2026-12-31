import { DateTime, Duration, Option } from "effect";

/** The API leaves the time zone out of some dates. They are all UTC. */
const parse = (date: string) => {
  const hasZone = /Z$|[+-]\d\d:\d\d$/.test(date);
  return DateTime.make(hasZone ? date : `${date.replace(" ", "T")}Z`);
};

const formatWith = (format: (date: DateTime.Utc) => string) => (date: string) =>
  Option.match(parse(date), { onNone: () => "", onSome: format });

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const intl = new Intl.DateTimeFormat("en-US", options);
  return (date: DateTime.Utc) => DateTime.formatIntl(date, intl);
};

const dayOfMonth = formatter({ day: "numeric" });
const month = formatter({ month: "long" });
const year = formatter({ year: "numeric" });
const time = formatter({
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const day = (date: DateTime.Utc) =>
  `${dayOfMonth(date)}. ${month(date)} ${year(date)}`;

const dayOfYear = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
});

const ago = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? "" : "s"} ago`;

export const formatDate = formatWith(day);

/** Like "Friday 2 January", in the visitor's time zone. */
export const formatDay = formatWith((date) =>
  DateTime.formatIntl(date, dayOfYear),
);

export const formatDatetime = formatWith(
  (date) => `${day(date)}, ${time(date)}`,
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
