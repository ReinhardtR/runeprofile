import { DateTime, Duration, Effect } from "effect";

import { Timestamp } from "@runeprofile/database";
import {
  DAYS_BETWEEN_CHECKS,
  nextCheckAfter,
} from "@runeprofile/domain/hiscore-checks";

import {
  type ClaimedCheck,
  ON_HOLD,
  SOMEONE_ELSE,
  type make as makeQueries,
} from "./hiscore-checks-sql.ts";

const MINUTE = Duration.toMillis("1 minute");
const DAY_MINUTES = 24 * 60;
/** The clock of the database, that says whose turn it is, isn't ours. */
const EARLY = "1 hour";

/** Saves what a check found out, and when the player has their next one. */
export const make = (queries: Effect.Success<typeof makeQueries>) => {
  /** After numbers of someone else, no check changes that they wait. */
  const save = Effect.fnUntraced(function* (
    { id: accountId, misses }: ClaimedCheck,
    check: Omit<Parameters<typeof queries.save>[0], "accountId">,
  ) {
    yield* misses === SOMEONE_ELSE
      ? queries.keepOnHold({
          accountId,
          checkedAt: yield* DateTime.now,
          ...(check.xpKnownAt && { xpKnownAt: check.xpKnownAt }),
        })
      : queries.save({ accountId, ...check });
  });

  const retry = Effect.fnUntraced(function* (
    claimed: ClaimedCheck,
    minutes: number,
    misses?: number,
  ) {
    yield* save(claimed, {
      nextCheckAt: DateTime.add(yield* DateTime.now, { minutes }),
      ...(misses !== undefined && { misses }),
    });
  });

  /** They have to sync first, or someone has to open their page. */
  const holdOff = Effect.fnUntraced(function* (
    claimed: ClaimedCheck,
    misses: number,
  ) {
    yield* save(claimed, {
      nextCheckAt: ON_HOLD,
      checkedAt: yield* DateTime.now,
      misses,
    });
  });

  const retryTomorrow = Effect.fnUntraced(function* (claimed: ClaimedCheck) {
    const minutes = DateTime.toEpochMillis(yield* DateTime.now) / MINUTE;
    yield* retry(claimed, DAY_MINUTES - (minutes % DAY_MINUTES));
  });

  /** The plugin was first, so there was nothing to ask. */
  const leaveToPlugin = (claimed: ClaimedCheck, now: DateTime.Utc) =>
    save(claimed, {
      nextCheckAt: DateTime.add(now, { days: DAYS_BETWEEN_CHECKS }),
      misses: 0,
    });

  const planAfterAnswer = Effect.fnUntraced(function* (
    claimed: ClaimedCheck,
    { hasGained }: { readonly hasGained: boolean },
  ) {
    const { updatedAt, confirmedAt, gainedAt } = claimed;
    const now = yield* DateTime.now;
    const times = {
      synced: Timestamp.toDateTime(updatedAt),
      gained: gainedAt && Timestamp.toDateTime(gainedAt),
    };
    const planned =
      confirmedAt !== null && confirmedAt > updatedAt
        ? nextCheckAfter(Timestamp.toDateTime(confirmedAt), times)
        : now;
    // A page was opened, or it's someone we ask about each day.
    const isExtra =
      !hasGained &&
      (planned === null ||
        DateTime.isGreaterThan(planned, DateTime.addDuration(now, EARLY)));
    yield* save(claimed, {
      checkedAt: now,
      xpKnownAt: now,
      misses: 0,
      ...(isExtra
        ? { nextCheckAt: planned }
        : {
            nextCheckAt: nextCheckAfter(
              now,
              hasGained ? { ...times, gained: now } : times,
            ),
            confirmedAt: now,
          }),
      ...(hasGained && { gainedAt: now }),
    });
  });

  return {
    save,
    retry,
    holdOff,
    retryTomorrow,
    leaveToPlugin,
    planAfterAnswer,
  };
};
