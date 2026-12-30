import { Context, Effect, Layer, Option, Schedule } from "effect";
import { SqlClient } from "effect/sql";

import type {
  AccountNotFound,
  Banned,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";
import {
  hasPluginKillCounts,
  withHiscores,
  withReported,
} from "@runeprofile/domain/boss-progress";
import { isOnHiscores } from "@runeprofile/domain/hiscores";
import { skillsOf } from "@runeprofile/domain/player-state";
import type { Numbers } from "@runeprofile/domain/progress";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";
import { getHiscoreBossKillCounts } from "@runeprofile/runescape/kc-milestones";

import { Activities } from "../activities/activities.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { Hiscores } from "../hiscores/hiscores.ts";
import { History, currentDay } from "../history/history.ts";
import { Background } from "../platform/background.ts";
import { Kv } from "../platform/kv.ts";
import * as PlayersSql from "../players/players-sql.ts";
import { Players } from "../players/players.ts";
import * as BossRecordsSql from "./boss-records-sql.ts";

/** Once: posting what this finds has to fit in the 30 seconds after an answer. */
const RETRY = { times: 1, schedule: Schedule.spaced("2 seconds") };

interface Reported {
  readonly killCounts: Numbers;
  readonly personalBests: Numbers;
}

/** The kill counts and best times of players. */
export class BossRecords extends Context.Service<
  BossRecords,
  {
    readonly report: (
      id: AccountId,
      reported: Reported,
    ) => Effect.Effect<void, Banned | AccountNotFound>;
    /**
     * Looks up someone whose plugin doesn't count kills. Gives the milestones
     * that they passed. Takes seconds.
     */
    readonly lookUp: (player: {
      readonly id: AccountId;
      readonly username: string;
      readonly accountType: number;
      readonly skills: Numbers;
      /** What they just reported, and what we have. */
      readonly killCounts: ReadonlyArray<Numbers>;
    }) => Effect.Effect<ReadonlyArray<Activity>>;
  }
>()("runeprofile/BossRecords") {
  static readonly layer = Layer.effect(
    BossRecords,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* BossRecordsSql.make;
      const playersQueries = yield* PlayersSql.make;
      const players = yield* Players;
      const activities = yield* Activities;
      const history = yield* History;
      const hiscores = yield* Hiscores;
      const activityMessages = yield* ActivityMessages;
      const kv = yield* Kv;

      const report = Effect.fn("BossRecords.report")(function* (
        id: AccountId,
        reported: Reported,
      ) {
        const news = yield* Effect.gen(function* () {
          const player = yield* players.lock(id);
          yield* history.closeLastDay(
            { ...player, id },
            yield* currentDay,
            Effect.map(playersQueries.findXp(id), (saved) =>
              skillsOf(Option.getOrNull(saved)?.xp ?? null),
            ),
          );
          const change = withReported(player.bosses, reported, {
            isResync: false,
          });
          if (change === null) return null;
          yield* queries.save({ accountId: id, ...change.records });
          yield* activities.add({
            accountId: id,
            clanName: player.clanName,
            activities: change.activities,
          });
          return { ...player, activities: change.activities };
        }).pipe(sql.withTransaction, Effect.catchTag("SqlError", Effect.die));

        if (news === null || news.activities.length === 0) return;
        const background = yield* Background;
        const { username, accountType, clanName } = news;
        yield* background.run(
          "Posting activities",
          activityMessages.post({
            accountId: id,
            username,
            accountType,
            clanName,
            activities: news.activities,
          }),
        );
      });

      const raiseKillCounts = Effect.fnUntraced(function* (
        id: AccountId,
        killCounts: Numbers,
      ) {
        const player = yield* players.lock(id);
        const change = withHiscores(player.bosses, killCounts);
        if (change === null) return [];
        yield* queries.save({ accountId: id, ...change.records });
        yield* activities.add({
          accountId: id,
          clanName: player.clanName,
          activities: change.activities,
        });
        return change.activities;
      });

      const lookUp = Effect.fn("BossRecords.lookUp")(function* (player: {
        readonly id: AccountId;
        readonly username: string;
        readonly accountType: number;
        readonly skills: Numbers;
        readonly killCounts: ReadonlyArray<Numbers>;
      }) {
        if (player.killCounts.some(hasPluginKillCounts)) return [];
        const key = `hiscore-check:${player.id}`;
        if (yield* kv.isMarked(key)) return [];

        const entry = yield* hiscores
          .find(
            player.username,
            getHiscoreLeaderboardForAccountType(player.accountType),
          )
          .pipe(
            Effect.retry(RETRY),
            Effect.catchTag("SiteUnavailable", () =>
              // They sync often, which doesn't help a site that is down.
              Effect.as(
                kv.mark(key, "unavailable", { expiresIn: "5 minutes" }),
                null,
              ),
            ),
          );
        if (entry === null) return [];
        if (Option.isNone(entry)) {
          yield* kv.mark(key, "unranked", { expiresIn: "1 hour" });
          return [];
        }
        // Someone else can have the name, or they are behind.
        if (!isOnHiscores(entry.value, player.skills)) return [];
        return yield* raiseKillCounts(
          player.id,
          getHiscoreBossKillCounts(entry.value),
        ).pipe(
          sql.withTransaction,
          // They can be gone by now.
          Effect.catchTag("AccountNotFound", () => Effect.succeed([])),
        );
      }, Effect.orDie);

      return BossRecords.of({ report, lookUp });
    }),
  );
}
