import {
  Array,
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
  Record,
  Ref,
  Schema,
  Semaphore,
} from "effect";
import { SqlError } from "effect/sql";

import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import {
  DAYS_BETWEEN_CHECKS,
  hasAllSkills,
  minutesAfterMiss,
} from "@runeprofile/domain/hiscore-checks";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { type Answered, Standings } from "../competitions/standings.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { currentDay } from "../history/history.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as ChecksPerMinute from "./checks-per-minute.ts";
import * as CircuitBreaker from "./circuit-breaker.ts";
import * as HiscoreChecksSql from "./hiscore-checks-sql.ts";
import { type ClaimedCheck, SOMEONE_ELSE } from "./hiscore-checks-sql.ts";
import { HiscoreGains, type StoreOutcome } from "./hiscore-gains.ts";
import { Hiscores } from "./hiscores.ts";
import * as NextCheck from "./next-check.ts";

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
 * The last request of a run has its answer before the next one starts, which
 * has to know how many had none. A request takes 4 seconds at most, and a cron
 * can be a few seconds early.
 */
const LAST_REQUEST_AT = Duration.toMillis("50 seconds");

/** Of these, one is for who isn't in a competition. */
const TURNS_PER_OTHER = 4;

/** After no answer. That says nothing about the player. */
const DOWN_RETRY_MINUTES = 30;

type StoredGains = Extract<StoreOutcome, { activities: unknown }>;

type Answer = HiscoreEntry | "not_found" | "down";

type Result =
  | StoreOutcome["result"]
  | Answered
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

/** Someone whose turn it is. */
interface Turn {
  /** Why there is no use to ask about them, if there isn't. */
  readonly findReasonToSkip: Effect.Effect<Result | null>;
  readonly username: string;
  /** Null for who has no profile. */
  readonly accountTypeId: number | null;
  readonly applyAnswer: (answer: Answer) => Effect.Effect<Result>;
}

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
    /** For who can have another name by now. */
    readonly requestNames: (
      ids: ReadonlyArray<AccountId>,
    ) => Effect.Effect<void>;
    /** Each minute: checks whose turn it is. Takes most of that minute. */
    readonly run: Effect.Effect<void>;
  }
>()("runeprofile/HiscoreChecks") {
  static readonly layer = Layer.effect(
    HiscoreChecks,
    Effect.gen(function* () {
      const queries = yield* HiscoreChecksSql.make;
      const nextCheck = NextCheck.make(queries);
      const hiscores = yield* Hiscores;
      const hiscoreGains = yield* HiscoreGains;
      const standings = yield* Standings;
      const activityMessages = yield* ActivityMessages;
      const kv = yield* Kv;

      /** 0 when they are off. */
      const checksPerMinute = (yield* ChecksPerMinute.make).pipe(
        orMiss,
        Effect.map(Option.getOrElse(() => 0)),
      );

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

      const requestNames = Effect.fn("HiscoreChecks.requestNames")(function* (
        ids: ReadonlyArray<AccountId>,
      ) {
        if (ids.length === 0 || (yield* checksPerMinute) === 0) return;
        yield* queries.requestNames(ids);
      });

      /** Why there is no use to ask about someone, if there isn't. */
      const findReasonToSkip = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
      ) {
        const { username, updatedAt, totalsDay } = claimed;
        const now = yield* DateTime.now;
        if (isPlaceholderUsername(username)) {
          yield* nextCheck.save(claimed, { nextCheckAt: null, checkedAt: now });
          return "no_name" as const;
        }
        if (claimed.isNameContested) {
          yield* nextCheck.save(claimed, {
            nextCheckAt: DateTime.add(now, { days: DAYS_BETWEEN_CHECKS }),
            checkedAt: now,
          });
          return "name_contested" as const;
        }
        // The hiscores are behind until a player logs out.
        const age = DateTime.distance(Timestamp.toDateTime(updatedAt), now);
        if (Duration.toDays(age) < 1) {
          yield* nextCheck.leaveToPlugin(claimed, now);
          return "synced" as const;
        }
        // A day has to be from the plugin or from the hiscores, or there would
        // be no going back to it.
        if (totalsDay >= (yield* currentDay)) {
          yield* nextCheck.retryTomorrow(claimed);
          return "not_today" as const;
        }
        return null;
      });

      const askHiscores = ({ username, accountTypeId }: Turn) =>
        hiscores
          .find(
            username,
            accountTypeId === null
              ? "normal"
              : getHiscoreLeaderboardForAccountType(accountTypeId),
          )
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
        answer: Answer,
        {
          startPosting,
        }: {
          readonly startPosting: (
            stored: StoredGains,
          ) => Effect.Effect<unknown>;
        },
      ) {
        if (answer === "down") {
          yield* nextCheck.retry(claimed, DOWN_RETRY_MINUTES);
          return answer;
        }
        if (answer === "not_found") {
          const misses = claimed.misses + 1;
          const minutes = minutesAfterMiss(misses);
          // Kept, so the next time is one try and not five.
          yield* minutes === null
            ? nextCheck.holdOff(claimed, misses)
            : nextCheck.retry(claimed, minutes, misses);
          return answer;
        }
        const stored = yield* hiscoreGains.store(claimed, answer);
        if ("activities" in stored) {
          // First, as nobody finds these again when the rest fails.
          if (stored.activities.length > 0) yield* startPosting(stored);
          yield* nextCheck.planAfterAnswer(claimed, {
            hasGained: stored.result === "gained",
          });
        } else if (stored.result === "synced") {
          yield* nextCheck.leaveToPlugin(claimed, yield* DateTime.now);
        } else if (stored.result === "not_today") {
          yield* nextCheck.retryTomorrow(claimed);
        } else {
          yield* nextCheck.holdOff(claimed, SOMEONE_ELSE);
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

        const findCompetitor = Effect.map(
          standings.claim,
          Option.map((claimed): Turn => ({
            findReasonToSkip: standings.findReasonToSkip(claimed),
            username: claimed.username,
            accountTypeId: claimed.accountType?.id ?? null,
            applyAnswer: (answer) => standings.addAnswer(claimed, answer),
          })),
        );
        const findOther = Effect.suspend(queries.claim).pipe(
          Effect.map(
            Option.map((claimed): Turn => ({
              findReasonToSkip: findReasonToSkip(claimed),
              username: claimed.username,
              accountTypeId: claimed.accountType.id,
              applyAnswer: (answer) =>
                applyAnswer(claimed, answer, {
                  startPosting: (stored) =>
                    FiberSet.run(posts, postActivities(claimed, stored)),
                }),
            })),
          ),
        );

        /**
         * Those in a competition go first: theirs start and end on time. Large
         * ones would keep everyone else waiting, so one in four is for those.
         */
        const findTurn = Effect.fnUntraced(function* (count: number) {
          const [first, second] =
            count % TURNS_PER_OTHER === TURNS_PER_OTHER - 1
              ? [findOther, findCompetitor]
              : [findCompetitor, findOther];
          const found = yield* first;
          return Option.isSome(found) ? found : yield* second;
        });

        const checkPlayer = Effect.fnUntraced(function* (turn: Turn) {
          const answer = yield* askHiscores(turn).pipe(
            Effect.onError(() => breaker.skipped),
          );
          yield* answer === "down" ? breaker.failed : breaker.answered;
          yield* countResult(yield* turn.applyAnswer(answer));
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
          const minute = Math.round(begunAt / MINUTE);
          const endsAt = minute * MINUTE + LAST_REQUEST_AT;
          const spreadOver = Math.min(endsAt - begunAt, SPREAD_OVER);
          for (let turn = 0; turn < perMinute; turn++) {
            const at = begunAt + (turn * spreadOver) / perMinute;
            yield* Effect.sleep(at - (yield* Clock.currentTimeMillis));
            if (!(yield* breaker.begin)) break;
            if ((yield* Clock.currentTimeMillis) > endsAt) break;
            const found = yield* findTurn(minute * perMinute + turn);
            if (Option.isNone(found)) break;
            const player = found.value;
            yield* player.findReasonToSkip.pipe(
              Effect.onError(() => breaker.skipped),
              Effect.flatMap((reason) =>
                reason === null
                  ? FiberSet.run(checks, countFailure(checkPlayer(player)))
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

        const byResult = Array.groupBy(yield* Ref.get(results), String);
        yield* Effect.logInfo("Checked players on the hiscores", {
          ...Record.map(byResult, Array.length),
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

      return HiscoreChecks.of({ plan, request, requestNames, run });
    }),
  );
}
