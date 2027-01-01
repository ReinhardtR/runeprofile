import { DateTime, Duration, Option } from "effect";

import type {
  Competition,
  CompetitionStatus,
} from "@runeprofile/contract/site/competitions";
import { formatRelativeTime } from "@runeprofile/ui/dates";
import { plural } from "@runeprofile/ui/numbers";

type Times = Pick<Competition, "startsAt" | "endsAt" | "status">;

export const millisOf = (time: string) =>
  DateTime.toEpochMillis(DateTime.makeUnsafe(time));

/** It can start or end while someone looks at it. */
export const statusNow = (
  { startsAt, endsAt, status }: Times,
  now: number,
): CompetitionStatus => {
  const isUnderWay = status === "planned" || status === "running";
  if (isUnderWay && now >= millisOf(endsAt)) return "provisional";
  return status === "planned" && now >= millisOf(startsAt) ? "running" : status;
};

const counted = (count: number, unit: string) =>
  count > 0 ? [plural(count, unit)] : [];

/** "2 days 3 hours", "5 minutes" */
export const spanText = (millis: number) => {
  const { days, hours, minutes } = Duration.parts(Duration.millis(millis));
  const text = [
    ...counted(days, "day"),
    ...counted(hours, "hour"),
    ...(days === 0 ? counted(minutes, "minute") : []),
  ].join(" ");
  return text || "less than a minute";
};

/** "Starts in 2 days", "3 hours left" or "Ended 5 hrs ago" */
export const timeText = (competition: Times, now: number) => {
  const status = statusNow(competition, now);
  const { startsAt, endsAt } = competition;
  if (status === "planned") {
    return `Starts in ${spanText(millisOf(startsAt) - now)}`;
  }
  return status === "running"
    ? `${spanText(millisOf(endsAt) - now)} left`
    : `Ended ${formatRelativeTime(endsAt)}`;
};

const formatIn = (
  time: string,
  options: Omit<Intl.DateTimeFormatOptions, "timeZone">,
  isLocal: boolean,
) => {
  const date = DateTime.makeUnsafe(time);
  return isLocal
    ? DateTime.formatLocal(date, { locale: "en-GB", ...options })
    : DateTime.formatUtc(date, { locale: "en-GB", ...options });
};

/** "Sun 3 Jan 2027, 18:00" where the visitor is, or in UTC. */
export const momentText = (time: string, isLocal: boolean) => {
  const text = formatIn(
    time,
    {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
    isLocal,
  );
  return isLocal ? text : `${text} UTC`;
};

/** What a field for a date and time holds. It has the time of the visitor. */
export const toField = (time: DateTime.DateTime) =>
  DateTime.formatIsoOffset(
    DateTime.setZone(time, DateTime.zoneMakeLocal()),
  ).slice(0, 16);

export const fromField = (value: string) =>
  value === ""
    ? Option.none()
    : Option.map(
        DateTime.makeZoned(value, {
          timeZone: DateTime.zoneMakeLocal(),
          adjustForTimeZone: true,
        }),
        DateTime.toUtc,
      );
