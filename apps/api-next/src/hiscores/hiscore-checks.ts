import {
  Cause,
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
  WEEKLY,
  hasAllSkills,
  minutesAfterMiss,
  waitAfter,
} from "@runeprofile/domain/hiscore-checks";
import type { Hiscores as Entry } from "@runeprofile/domain/hiscores";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { ActivityMessages } from "../discord/activity-messages.ts";
import { currentDay } from "../history/history.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as HiscoreChecksSql from "./hiscore-checks-sql.ts";
import type { Claimed } from "./hiscore-checks-sql.ts";
import { HiscoreGains, type Stored } from "./hiscore-gains.ts";
import { Hiscores } from "./hiscores.ts";
import * as Questions from "./questions.ts";

/**
 * How many players to look up each minute. The job is off without it. In KV, so
 * it can be changed or stopped without a deploy:
 * `wrangler kv key put --binding KV hiscore-checks-per-minute 60`
 */
export const SPEED_KEY = "hiscore-checks-per-minute";
const MAX_PER_MINUTE = 240;
const Speed = Schema.Int.check(Schema.isGreaterThanOrEqualTo(1));

export const PAUSE_KEY = "hiscore-checks-paused";
const Pause = Schema.Struct({
  until: Schema.Finite,
  minutes: Schema.Finite,
});
const MAX_PAUSE_MINUTES = 60;

/** All within the minute, or it would run into the next run. */
const SPREAD_OVER = Duration.toMillis("55 seconds");

const DAY_MINUTES = 24 * 60;
/** After no answer. That says nothing about the player. */
const DOWN_RETRY_MINUTES = 30;

type Result =
  | Stored["result"]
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
      const speed = Effect.gen(function* () {
        const perMinute = yield* kv.get(SPEED_KEY, Speed).pipe(orMiss);
        return Math.min(
          Option.getOrElse(perMinute, () => 0),
          MAX_PER_MINUTE,
        );
      });

      const plan = Effect.gen(function* () {
        if ((yield* speed) === 0) return;
        yield* queries.planStopped();
        yield* queries.planSupporters();
      }).pipe(Effect.withSpan("HiscoreChecks.plan"));

      const request = Effect.fn("HiscoreChecks.request")(function* (
        username: string,
      ) {
        if ((yield* speed) > 0) yield* queries.request(username);
      });

      const retry = Effect.fnUntraced(function* (
        { id: accountId }: Claimed,
        minutes: number,
        misses?: number,
      ) {
        yield* queries.save({
          accountId,
          nextCheckAt: DateTime.add(yield* DateTime.now, { minutes }),
          ...(misses !== undefined && { misses }),
        });
      });

      /** No use to try again until something changes. */
      const giveUp = Effect.fnUntraced(function* (
        { id: accountId }: Claimed,
        misses = 0,
      ) {
        yield* queries.save({
          accountId,
          nextCheckAt: null,
          checkedAt: yield* DateTime.now,
          misses,
        });
      });

      /** The plugin was first, so there was nothing to ask. */
      const leaveToPlugin = ({ id: accountId }: Claimed, now: DateTime.Utc) =>
        queries.save({
          accountId,
          nextCheckAt: DateTime.add(now, { days: WEEKLY }),
          misses: 0,
        });

      const planNext = Effect.fnUntraced(function* (
        { id: accountId, updatedAt, confirmedAt, gainedAt }: Claimed,
        { hasGained }: { readonly hasGained: boolean },
      ) {
        const now = yield* DateTime.now;
        const daysAgo = (time: Timestamp.Timestamp) =>
          Duration.toDays(DateTime.distance(Timestamp.toDateTime(time), now));
        const seen = [updatedAt, ...(gainedAt === null ? [] : [gainedAt])];
        const wait = hasGained
          ? WEEKLY
          : waitAfter({
              seen: Math.min(...seen.map(daysAgo)),
              checked:
                confirmedAt !== null && confirmedAt > updatedAt
                  ? daysAgo(confirmedAt)
                  : null,
            });
        yield* queries.save({
          accountId,
          nextCheckAt: wait === null ? null : DateTime.add(now, { days: wait }),
          checkedAt: now,
          confirmedAt: now,
          misses: 0,
          ...(hasGained && { gainedAt: now }),
        });
      });

      /** Why there is no use to ask about someone, if there isn't. */
      const findObstacle = Effect.fnUntraced(function* (claimed: Claimed) {
        const { id: accountId, username, updatedAt, totalsDay } = claimed;
        const now = yield* DateTime.now;
        if (isPlaceholderUsername(username)) {
          yield* giveUp(claimed);
          return "no_name" as const;
        }
        if (claimed.isNameContested) {
          yield* queries.save({
            accountId,
            nextCheckAt: DateTime.add(now, { days: WEEKLY }),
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
          const minutes = DateTime.toEpochMillis(now) / 60_000;
          yield* retry(claimed, DAY_MINUTES - (minutes % DAY_MINUTES));
          return "not_today" as const;
        }
        return null;
      });

      const ask = ({ username, accountType }: Claimed) =>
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

      const handle = Effect.fnUntraced(function* (
        claimed: Claimed,
        answer: Entry | "not_found" | "down",
      ) {
        if (answer === "down") {
          yield* retry(claimed, DOWN_RETRY_MINUTES);
          return { result: answer };
        }
        if (answer === "not_found") {
          const misses = claimed.misses + 1;
          const minutes = minutesAfterMiss(misses);
          // Kept, so the next time is one try and not five.
          yield* minutes === null
            ? giveUp(claimed, misses)
            : retry(claimed, minutes, misses);
          return { result: answer };
        }
        const stored = yield* hiscoreGains.store(claimed, answer);
        if ("activities" in stored) {
          yield* planNext(claimed, { hasGained: stored.result === "gained" });
        } else if (stored.result === "synced") {
          yield* leaveToPlugin(claimed, yield* DateTime.now);
        } else {
          yield* giveUp(claimed);
        }
        return stored;
      });

      const checkPlayers = Effect.fnUntraced(function* (perMinute: number) {
        const questions = yield* Questions.make;
        const hasAnswered = yield* Ref.make(false);
        const results = yield* Ref.make<ReadonlyArray<Result>>([]);
        const count = (result: Result) =>
          Ref.update(results, (results) => [...results, result]);
        // Drawing cards side by side runs out of memory.
        const oneAtATime = yield* Semaphore.make(1);

        /** The numbers are stored by now, so this may fail. */
        const post = (
          { id, username, accountType }: Claimed,
          { clanName, activities }: Extract<Stored, { activities: unknown }>,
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

        const check = Effect.fnUntraced(function* (claimed: Claimed) {
          const answer = yield* ask(claimed).pipe(
            Effect.onError(() => questions.skipped),
          );
          if (answer === "down") {
            yield* questions.failed;
          } else {
            yield* questions.answered;
            yield* Ref.set(hasAnswered, true);
          }
          const stored = yield* handle(claimed, answer);
          yield* count(stored.result);
          if ("activities" in stored && stored.activities.length > 0) {
            yield* post(claimed, stored);
          }
        });

        /** The others go on. The claim runs out, so they get another turn. */
        const orFail = Effect.catchCause((cause: Cause.Cause<unknown>) =>
          Effect.andThen(
            count("failed"),
            Effect.logError("Checking a player failed", kindOf(cause)),
          ),
        );

        const begunAt = yield* DateTime.now;
        const checks = yield* FiberSet.make<void>();
        for (let turn = 0; turn < perMinute; turn++) {
          const at = DateTime.add(begunAt, {
            milliseconds: (turn * SPREAD_OVER) / perMinute,
          });
          yield* Effect.sleep(DateTime.distance(yield* DateTime.now, at));
          if (!(yield* questions.begin)) break;
          const claimed = yield* queries.claim();
          if (Option.isNone(claimed)) break;
          const obstacle = yield* findObstacle(claimed.value);
          if (obstacle === null) {
            yield* FiberSet.run(checks, orFail(check(claimed.value)));
          } else {
            yield* questions.skipped;
            yield* count(obstacle);
          }
        }
        yield* FiberSet.awaitEmpty(checks);

        const failures = yield* questions.failures;
        const counts: { [result in Result]?: number } = {};
        for (const result of yield* Ref.get(results)) {
          counts[result] = (counts[result] ?? 0) + 1;
        }
        return {
          counts,
          hasAnswered: yield* Ref.get(hasAnswered),
          isDown:
            failures >= Questions.MAX_FAILURES ||
            (failures > 0 && !(yield* Ref.get(hasAnswered))),
        };
      }, Effect.scoped);

      const run = Effect.gen(function* () {
        const perMinute = yield* speed;
        if (perMinute === 0) return;
        const pause = yield* kv.get(PAUSE_KEY, Pause).pipe(orMiss);
        const now = DateTime.toEpochMillis(yield* DateTime.now);
        if (Option.isSome(pause) && pause.value.until > now) return;

        const { counts, hasAnswered, isDown } = yield* checkPlayers(perMinute);
        if (isDown) {
          const last = Option.match(pause, {
            onNone: () => 1,
            onSome: ({ minutes }) => minutes,
          });
          const minutes = Math.min(last * 2, MAX_PAUSE_MINUTES);
          const until = DateTime.add(yield* DateTime.now, { minutes });
          yield* kv.put(PAUSE_KEY, Pause, {
            until: DateTime.toEpochMillis(until),
            minutes,
          });
        } else if (Option.isSome(pause) && hasAnswered) {
          yield* kv.remove(PAUSE_KEY);
        }
        yield* Effect.logInfo("Checked players on the hiscores", {
          ...counts,
          is_down: isDown,
        });
      }).pipe(Effect.orDie, Effect.withSpan("HiscoreChecks.run"));

      return HiscoreChecks.of({ plan, request, run });
    }),
  );
}
