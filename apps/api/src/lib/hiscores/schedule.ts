const DAY_MS = 86_400_000;

export const WEEKLY = 7;
const MONTHLY = 30;
/** Players we haven't seen for longer are only checked when someone looks. */
export const FORGOTTEN_AFTER_DAYS = 90;

/** The hiscores say so too when they have a bad moment, so ask a few times. */
const MISS_RETRY_MINUTES = [1, 2, 4, 8];

export type CheckState = {
  /** Their last sync, or the last time the hiscores showed a gain. */
  lastSeenAt: number;
  /** The last sync, or the last check that was about them. */
  knownAt: number;
  /** If that was a check. */
  isChecked: boolean;
};

/**
 * How many days until the next check. Null is never, by itself. Waits twice as
 * long as it already took without a gain, however many checks that were.
 */
export function getWaitDays(
  { lastSeenAt, knownAt, isChecked }: CheckState,
  hasGained: boolean,
  now: Date,
): number | null {
  if (hasGained) return WEEKLY;
  const daysAway = (now.getTime() - lastSeenAt) / DAY_MS;
  if (daysAway > FORGOTTEN_AFTER_DAYS) return null;
  if (daysAway > MONTHLY) return MONTHLY;
  const daysSince = isChecked
    ? Math.round((now.getTime() - knownAt) / DAY_MS)
    : 0;
  return Math.min(Math.max(daysSince * 2, WEEKLY), MONTHLY);
}

/** How long until a player who wasn't found gets another try, if any. */
export const getMissRetryMinutes = (misses: number): number | null =>
  MISS_RETRY_MINUTES[misses - 1] ?? null;
