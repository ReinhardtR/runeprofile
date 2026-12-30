import { Context, DateTime, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";
import type { BossProgress } from "@runeprofile/domain/boss-progress";
import { withDay } from "@runeprofile/domain/history";
import type { Progress } from "@runeprofile/domain/progress";
import { getMetricTotals } from "@runeprofile/runescape/history-metrics";
import { getBossKillCounts } from "@runeprofile/runescape/kc-milestones";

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
    readonly closeLastDay: <R>(
      player: LastDay,
      /** The caller saves the same one: midnight can pass in between. */
      today: string,
      skills: Effect.Effect<Progress["skills"], never, R>,
    ) => Effect.Effect<void, never, R>;
  }
>()("runeprofile/History") {
  static readonly layer = Layer.effect(
    History,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* HistorySql.make;

      const closeDay = Effect.fnUntraced(
        function* <R>(
          { id, totalsDay, bosses }: LastDay,
          today: string,
          skills: Effect.Effect<Progress["skills"], never, R>,
        ) {
          const last = yield* queries.findLastMonth(id);
          const month = withDay(Option.getOrNull(last), {
            day: totalsDay,
            totals: getMetricTotals({
              skills: [...(yield* skills)],
              killCounts:
                bosses?.highestKillCounts ??
                getBossKillCounts(bosses?.killCounts ?? {}),
            }),
          });
          if (month) yield* queries.saveMonth({ accountId: id, ...month });
          yield* queries.setTotalsDay({ id, day: today });
        },
        // Only this is undone when it fails: a day is not worth a sync.
        sql.withTransaction,
        Effect.catchCause((cause) =>
          Effect.logError("Closing a day failed", cause),
        ),
      );

      return History.of({
        closeLastDay: Effect.fn("History.closeLastDay")(
          function* (player, today, skills) {
            if (player.totalsDay < today) {
              yield* closeDay(player, today, skills);
            }
          },
        ),
      });
    }),
  );
}
