import { Context, DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";
import {
  type BossProgress,
  highestKillCountsOf,
} from "@runeprofile/domain/boss-progress";
import type { HistoryMonth } from "@runeprofile/domain/gains";
import { monthUntil, monthWithDay } from "@runeprofile/domain/history";
import type { Progress } from "@runeprofile/domain/progress";
import { getMetricTotals } from "@runeprofile/runescape/history-metrics";

import * as HistorySql from "./history-sql.ts";

export const currentDay = Effect.map(DateTime.now, DateTime.formatIsoDateUtc);

interface LastDay {
  readonly id: AccountId;
  readonly totalsDay: string;
  readonly bosses: BossProgress | null;
}

/** What players had at the end of each day. */
export class History extends Context.Service<
  History,
  {
    /**
     * Keeps what a player had on the last day that we heard of them, when that
     * is over. For a transaction that has their account locked, and is about to
     * change their XP or kill counts.
     */
    readonly closeLastDay: (
      player: LastDay,
      /** The caller saves the same one: midnight can pass in between. */
      today: string,
      skills: Effect.Effect<Progress["skills"]>,
    ) => Effect.Effect<void>;
    /** The same for numbers that can wait: when it fails, all of it does. */
    readonly closeLastDayOrDie: (
      player: LastDay,
      today: string,
      skills: Progress["skills"],
    ) => Effect.Effect<void>;
    /** The last month up to and including a day, if we knew anything then. */
    readonly lastMonthUntil: (
      id: AccountId,
      day: string,
    ) => Effect.Effect<Option.Option<HistoryMonth>>;
    /** Forgets what came after a day, and gives the last month of what is left. */
    readonly forgetAfter: (
      id: AccountId,
      day: string,
    ) => Effect.Effect<Option.Option<HistoryMonth>>;
  }
>()("runeprofile/History") {
  static readonly layer = Layer.effect(
    History,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* HistorySql.make;

      const closeDay = Effect.fnUntraced(function* (
        { id, totalsDay, bosses }: LastDay,
        today: string,
        skills: Progress["skills"],
      ) {
        const last = yield* queries.findLastMonth(id);
        const month = monthWithDay(Option.getOrNull(last), {
          day: totalsDay,
          totals: getMetricTotals({
            skills: [...skills],
            killCounts: highestKillCountsOf(bosses),
          }),
        });
        if (month) yield* queries.saveMonth({ accountId: id, ...month });
        yield* queries.setTotalsDay({ id, day: today });
      });

      const lastMonthUntil = Effect.fn("History.lastMonthUntil")(function* (
        id: AccountId,
        day: string,
      ) {
        const month = yield* queries.findMonthOf({ id, day });
        return Option.map(month, (month) => monthUntil(month, day)).pipe(
          Option.filter(({ days }) => days.length > 0),
        );
      });

      const forgetAfter = Effect.fn("History.forgetAfter")(function* (
        id: AccountId,
        day: string,
      ) {
        const last = yield* lastMonthUntil(id, day);
        yield* queries.removeMonthsAfter({
          id,
          month: Option.isSome(last) ? last.value.month : "-infinity",
        });
        if (Option.isSome(last)) {
          yield* queries.saveMonth({ accountId: id, ...last.value });
        }
        return last;
      });

      return History.of({
        closeLastDay: Effect.fn("History.closeLastDay")(
          function* (player, today, skills) {
            if (player.totalsDay >= today) return;
            yield* Effect.flatMap(skills, (skills) =>
              closeDay(player, today, skills),
            ).pipe(
              // Only this is undone when it fails: a day is not worth a sync.
              sql.withTransaction,
              Effect.ignoreCause({
                log: "Error",
                message: "Closing a day failed",
              }),
            );
          },
        ),
        closeLastDayOrDie: Effect.fn("History.closeLastDayOrDie")(
          function* (player, today, skills) {
            if (player.totalsDay < today) {
              yield* closeDay(player, today, skills);
            }
          },
        ),
        lastMonthUntil,
        forgetAfter,
      });
    }),
  );
}
