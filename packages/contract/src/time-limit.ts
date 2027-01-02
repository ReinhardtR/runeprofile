import { Context, Duration } from "effect";

/**
 * How long an endpoint may take to answer, with the time in which the request
 * arrives. Without it, a query that hangs never gets an answer or a log line.
 */
export const TimeLimit = Context.Reference<Duration.Duration>(
  "runeprofile/contract/TimeLimit",
  { defaultValue: () => Duration.seconds(30) },
);

/** For a request with files, as many people have a slow connection. */
export const UPLOAD_TIME_LIMIT = Duration.minutes(2);
