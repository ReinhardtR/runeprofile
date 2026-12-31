import {
  Cause,
  Clock,
  Context,
  DateTime,
  Duration,
  Effect,
  FiberSet,
  Layer,
  Option,
  Predicate,
  Ref,
  Schema,
  Semaphore,
} from "effect";
import { SqlError } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import {
  DAYS_BETWEEN_CHECKS,
  hasAllSkills,
  minutesAfterMiss,
  nextCheckAfter,
} from "@runeprofile/domain/hiscore-checks";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { ActivityMessages } from "../discord/activity-messages.ts";
import { currentDay } from "../history/history.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as CircuitBreaker from "./circuit-breaker.ts";
import * as HiscoreChecksSql from "./hiscore-checks-sql.ts";
import {
  type ClaimedCheck,
  ON_HOLD,
  SOMEONE_ELSE,
} from "./hiscore-checks-sql.ts";
import { HiscoreGains, type StoreOutcome } from "./hiscore-gains.ts";
import { Hiscores } from "./hiscores.ts";

/**
 * How many players to look up each minute. The job is off without it. In KV, so
 * it can be changed or stopped without a deploy:
 * `wrangler kv key put --binding KV hiscore-checks-per-minute 60`
 */
export const PER_MINUTE_KEY = "hiscore-checks-per-minute";
const MAX_PER_MINUTE = 240;
const PerMinute = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const PAUSE_KEY = "hiscore-checks-paused";
/** How the hiscores are doing, for the next run. Nothing when that is fine. */
const Trouble = Schema.Struct({
  /** Nobody is asked about before it. */
  until: Schema.Finite,
  /** How long the last pause was, since there was an answer. */
  minutes: Schema.Finite,
  /** Requests in a row without an answer, since the last pause. */
  failures: Schema.Finite,
});
type Trouble = typeof Trouble.Type;
const NO_TROUBLE: Trouble = { until: 0, minutes: 0, failures: 0 };
const MAX_PAUSE_MINUTES = 60;

const MINUTE = Duration.toMillis("1 minute");
const SPREAD_OVER = Duration.toMillis("45 seconds");
/**
 * The last question of a run has its answer before the next one starts, which
 * has to know how many had none. A question takes 4 seconds at most, and a cron
 * can be a few seconds early.
 */
const LAST_QUESTION_AT = Duration.toMillis("50 seconds");

const DAY_MINUTES = 24 * 60;
/** The clock of the database, that says whose turn it is, isn't ours. */
const EARLY = "1 hour";
/** After no answer. That says nothing about the player. */
const DOWN_RETRY_MINUTES = 30;

type StoredGains = Extract<StoreOutcome, { activities: unknown }>;

type Result =
  | StoreOutcome["result"]
  /** Not asked: we made up their name, as they are banned. */
  | "no_name"
  | "name_contested"
  /** Not asked: the plugin sent kill counts today. */
  | "not_today"
  /** Not on the hiscores, or so they say: they are wrong about it at times. */
  | "not_found"
  /** No answer, or one we can't read. */
  | "down"
  /** Something is wrong on our side. */
  | "failed";

/** Only the kind of error, as the rest of it can have the name of a player. */
const kindOf = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  if (SqlError.isSqlError(error)) return error.reason._tag;
  if (Predicate.hasProperty(error, "_tag")) return String(error._tag);
  return error instanceof Error ? error.name : "Unknown";
};

/**
 * Looks players up on the official hiscores when their plugin doesn't tell us
 * how they are doing. The table has whose turn it is.
 */
export class HiscoreChecks extends Context.Service<
  HiscoreChecks,
  {
    /** Once a day: gives everyone who needs checks a turn. */
    readonly plan: Effect.Effect<void>;
    /** For someone whose page is opened. */
    readonly request: (username: string) => Effect.Effect<void>;
    /** Each minute: checks whose turn it is. Takes most of that minute. */
    readonly run: Effect.Effect<void>;
  }
>()("runeprofile/HiscoreChecks") {
  static readonly layer = Layer.effect(
    HiscoreChecks,
    Effect.gen(function* () {
      const queries = yield* HiscoreChecksSql.make;
      const hiscores = yield* Hiscores;
      const hiscoreGains = yield* HiscoreGains;
      const activityMessages = yield* ActivityMessages;
      const kv = yield* Kv;

      /** 0 when it's off. */
      const checksPerMinute = Effect.gen(function* () {
        const saved = yield* kv.get(PER_MINUTE_KEY, PerMinute).pipe(orMiss);
        return Math.min(
          Option.getOrElse(saved, () => 0),
          MAX_PER_MINUTE,
        );
      });

      const plan = Effect.gen(function* () {
        if ((yield* checksPerMinute) === 0) return;
        yield* queries.planStopped();
        yield* queries.planSupporters();
      }).pipe(Effect.withSpan("HiscoreChecks.plan"));

      const request = Effect.fn("HiscoreChecks.request")(function* (
        username: string,
      ) {
        if ((yield* checksPerMinute) > 0) yield* queries.request(username);
      });

      /** After numbers of someone else, no check changes that they wait. */
      const saveCheck = Effect.fnUntraced(function* (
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
        yield* saveCheck(claimed, {
          nextCheckAt: DateTime.add(yield* DateTime.now, { minutes }),
          ...(misses !== undefined && { misses }),
        });
      });

      /** They have to sync first, or someone has to open their page. */
      const holdOff = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
        misses: number,
      ) {
        yield* saveCheck(claimed, {
          nextCheckAt: ON_HOLD,
          checkedAt: yield* DateTime.now,
          misses,
        });
      });

      const retryTomorrow = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
      ) {
        const minutes = DateTime.toEpochMillis(yield* DateTime.now) / MINUTE;
        yield* retry(claimed, DAY_MINUTES - (minutes % DAY_MINUTES));
      });

      /** The plugin was first, so there was nothing to ask. */
      const leaveToPlugin = (claimed: ClaimedCheck, now: DateTime.Utc) =>
        saveCheck(claimed, {
          nextCheckAt: DateTime.add(now, { days: DAYS_BETWEEN_CHECKS }),
          misses: 0,
        });

      const planNext = Effect.fnUntraced(function* (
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
        yield* saveCheck(claimed, {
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

      /** Why there is no use to ask about someone, if there isn't. */
      const findReasonToSkip = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
      ) {
        const { username, updatedAt, totalsDay } = claimed;
        const now = yield* DateTime.now;
        if (isPlaceholderUsername(username)) {
          yield* saveCheck(claimed, { nextCheckAt: null, checkedAt: now });
          return "no_name" as const;
        }
        if (claimed.isNameContested) {
          yield* saveCheck(claimed, {
            nextCheckAt: DateTime.add(now, { days: DAYS_BETWEEN_CHECKS }),
            checkedAt: now,
          });
          return "name_contested" as const;
        }
        // The hiscores are behind until a player logs out.
        const age = DateTime.distance(Timestamp.toDateTime(updatedAt), now);
        if (Duration.toDays(age) < 1) {
          yield* leaveToPlugin(claimed, now);
          return "synced" as const;
        }
        // A day has to be from the plugin or from the hiscores, or there would
        // be no going back to it.
        if (totalsDay >= (yield* currentDay)) {
          yield* retryTomorrow(claimed);
          return "not_today" as const;
        }
        return null;
      });

      const askHiscores = ({ username, accountType }: ClaimedCheck) =>
        hiscores
          .find(username, getHiscoreLeaderboardForAccountType(accountType.id))
          .pipe(
            Effect.map(
              Option.match({
                onNone: () => "not_found" as const,
                onSome: (entry) =>
                  hasAllSkills(entry) ? entry : ("down" as const),
              }),
            ),
            Effect.catchTag("SiteUnavailable", () =>
              Effect.succeed("down" as const),
            ),
          );

      const applyAnswer = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
        answer: HiscoreEntry | "not_found" | "down",
        {
          startPosting,
        }: {
          readonly startPosting: (
            stored: StoredGains,
          ) => Effect.Effect<unknown>;
        },
      ) {
        if (answer === "down") {
          yield* retry(claimed, DOWN_RETRY_MINUTES);
          return answer;
        }
        if (answer === "not_found") {
          const misses = claimed.misses + 1;
          const minutes = minutesAfterMiss(misses);
          // Kept, so the next time is one try and not five.
          yield* minutes === null
            ? holdOff(claimed, misses)
            : retry(claimed, minutes, misses);
          return answer;
        }
        const stored = yield* hiscoreGains.store(claimed, answer);
        if ("activities" in stored) {
          // First, as nobody finds these again when the rest fails.
          if (stored.activities.length > 0) yield* startPosting(stored);
          yield* planNext(claimed, { hasGained: stored.result === "gained" });
        } else if (stored.result === "synced") {
          yield* leaveToPlugin(claimed, yield* DateTime.now);
        } else if (stored.result === "not_today") {
          yield* retryTomorrow(claimed);
        } else {
          yield* holdOff(claimed, SOMEONE_ELSE);
        }
        return stored.result;
      });

      const saveTrouble = Effect.fnUntraced(function* (
        last: Trouble,
        breaker: Effect.Success<ReturnType<typeof CircuitBreaker.make>>,
      ) {
        const failures = yield* breaker.failures;
        if (failures >= CircuitBreaker.MAX_FAILURES) {
          const minutes = Math.min(
            Math.max(last.minutes, 1) * 2,
            MAX_PAUSE_MINUTES,
          );
          const until = DateTime.add(yield* DateTime.now, { minutes });
          yield* kv.put(PAUSE_KEY, Trouble, {
            until: DateTime.toEpochMillis(until),
            minutes,
            failures: 0,
          });
          return;
        }
        const minutes = (yield* breaker.hasAnswered) ? 0 : last.minutes;
        if (minutes + failures === 0) {
          if (last !== NO_TROUBLE) yield* kv.remove(PAUSE_KEY);
        } else if (minutes !== last.minutes || failures !== last.failures) {
          yield* kv.put(PAUSE_KEY, Trouble, { until: 0, minutes, failures });
        }
      });

      const checkPlayers = Effect.fnUntraced(function* (
        perMinute: number,
        trouble: Trouble,
      ) {
        const breaker = yield* CircuitBreaker.make(trouble.failures);
        const results = yield* Ref.make<ReadonlyArray<Result>>([]);
        const countResult = (result: Result) =>
          Ref.update(results, (results) => [...results, result]);
        const checks = yield* FiberSet.make<void>();
        const posts = yield* FiberSet.make<void>();
        // Drawing cards side by side runs out of memory.
        const oneAtATime = yield* Semaphore.make(1);

        /** The numbers are stored by now, so this may fail. */
        const postActivities = (
          { id, username, accountType }: ClaimedCheck,
          { clanName, activities }: StoredGains,
        ) =>
          activityMessages
            .post({
              accountId: id,
              username,
              accountType,
              clanName,
              activities,
            })
            .pipe(
              Effect.catchCause((cause) =>
                Effect.logError("Posting activities failed", kindOf(cause)),
              ),
              (posting) => oneAtATime.withPermit(posting),
            );

        const checkPlayer = Effect.fnUntraced(function* (
          claimed: ClaimedCheck,
        ) {
          const answer = yield* askHiscores(claimed).pipe(
            Effect.onError(() => breaker.skipped),
          );
          yield* answer === "down" ? breaker.failed : breaker.answered;
          const result = yield* applyAnswer(claimed, answer, {
            startPosting: (stored) =>
              FiberSet.run(posts, postActivities(claimed, stored)),
          });
          yield* countResult(result);
        });

        /** The others go on. The claim runs out, so they get another turn. */
        const countFailure = Effect.catchCause((cause: Cause.Cause<unknown>) =>
          Effect.andThen(
            countResult("failed"),
            Effect.logError("Checking a player failed", kindOf(cause)),
          ),
        );

        const startChecks = Effect.gen(function* () {
          const begunAt = yield* Clock.currentTimeMillis;
          // The cron can be a bit early or late.
          const endsAt =
            Math.round(begunAt / MINUTE) * MINUTE + LAST_QUESTION_AT;
          const spreadOver = Math.min(endsAt - begunAt, SPREAD_OVER);
          for (let turn = 0; turn < perMinute; turn++) {
            const at = begunAt + (turn * spreadOver) / perMinute;
            yield* Effect.sleep(at - (yield* Clock.currentTimeMillis));
            if (!(yield* breaker.begin)) break;
            if ((yield* Clock.currentTimeMillis) > endsAt) break;
            const claimed = yield* queries.claim();
            if (Option.isNone(claimed)) break;
            yield* findReasonToSkip(claimed.value).pipe(
              Effect.onError(() => breaker.skipped),
              Effect.flatMap((reason) =>
                reason === null
                  ? FiberSet.run(
                      checks,
                      countFailure(checkPlayer(claimed.value)),
                    )
                  : Effect.andThen(breaker.skipped, countResult(reason)),
              ),
              countFailure,
            );
          }
        });

        // Whatever breaks from here on, the news of who is stored goes out.
        yield* startChecks.pipe(
          Effect.catchCause((cause) =>
            Effect.logError("Picking players failed", kindOf(cause)),
          ),
        );
        yield* FiberSet.awaitEmpty(checks);
        // Not after the posts: the next run can start before they are done.
        yield* saveTrouble(trouble, breaker).pipe(
          Effect.ignoreCause({
            log: "Error",
            message: "Saving how the hiscores are doing failed",
          }),
        );
        yield* FiberSet.awaitEmpty(posts);

        const counts: { [result in Result]?: number } = {};
        for (const result of yield* Ref.get(results)) {
          counts[result] = (counts[result] ?? 0) + 1;
        }
        yield* Effect.logInfo("Checked players on the hiscores", {
          ...counts,
          is_down: (yield* breaker.failures) >= CircuitBreaker.MAX_FAILURES,
        });
      }, Effect.scoped);

      const run = Effect.gen(function* () {
        const perMinute = yield* checksPerMinute;
        if (perMinute === 0) return;
        const saved = yield* kv
          .get(PAUSE_KEY, Trouble, { maxAge: "30 seconds" })
          .pipe(orMiss);
        const trouble = Option.getOrElse(saved, () => NO_TROUBLE);
        if (trouble.until > (yield* Clock.currentTimeMillis)) return;
        yield* checkPlayers(perMinute, trouble);
      }).pipe(Effect.orDie, Effect.withSpan("HiscoreChecks.run"));

      return HiscoreChecks.of({ plan, request, run });
    }),
  );
}
