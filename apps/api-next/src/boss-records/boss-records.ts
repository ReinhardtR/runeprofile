import {
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Record,
  Schedule,
} from "effect";

import type {
  AccountNotFound,
  Banned,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";
import {
  type BossProgress,
  hasPluginKillCounts,
  newKillsIn,
  withHiscores,
  withKillReport,
  withReported,
} from "@runeprofile/domain/boss-progress";
import { isEntryOf } from "@runeprofile/domain/hiscores";
import type { Numbers } from "@runeprofile/domain/progress";
import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape/hiscores";
import { getHiscoreBossKillCounts } from "@runeprofile/runescape/kc-milestones";

import { Activities } from "../activities/activities.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import * as HiscoreGainsSql from "../hiscores/hiscore-gains-sql.ts";
import { Hiscores } from "../hiscores/hiscores.ts";
import { History, currentDay } from "../history/history.ts";
import { Background } from "../platform/background.ts";
import { Kv } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { type LockedPlayer, Players } from "../players/players.ts";
import * as BossRecordsSql from "./boss-records-sql.ts";

/** Once: posting what this finds has to fit in the 30 seconds after an answer. */
const RETRY = { times: 1, schedule: Schedule.spaced("2 seconds") };

interface ReportedRecords {
  readonly killCounts: Numbers;
  readonly personalBests: Numbers;
}

type Owner = Pick<LockedPlayer, "id" | "clanName" | "bosses">;

/** The kill counts and best times of players. */
export class BossRecords extends Context.Service<
  BossRecords,
  {
    readonly report: (
      id: AccountId,
      reported: ReportedRecords,
    ) => Effect.Effect<void, Banned | AccountNotFound>;
    /**
     * Saves what is new, and gives their records after it. For a transaction
     * that has the player locked.
     */
    readonly add: (
      player: Owner,
      reported: ReportedRecords,
      options: { readonly isResync: boolean },
    ) => Effect.Effect<{
      readonly bosses: BossProgress | null;
      readonly milestones: ReadonlyArray<Activity>;
    }>;
    /**
     * Looks up someone whose plugin doesn't count kills. Gives the milestones
     * that they passed. Takes seconds.
     */
    readonly raiseFromHiscores: (player: {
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
      const transaction = yield* Transactions.make;
      const queries = yield* BossRecordsSql.make;
      const hiscoreGainsQueries = yield* HiscoreGainsSql.make;
      const players = yield* Players;
      const activities = yield* Activities;
      const history = yield* History;
      const hiscores = yield* Hiscores;
      const activityMessages = yield* ActivityMessages;
      const kv = yield* Kv;

      const saveChange = Effect.fnUntraced(function* (
        { id, clanName, bosses }: Owner,
        change: ReturnType<typeof withReported>,
      ) {
        if (change === null) return { bosses, milestones: [] };
        yield* queries.save({ accountId: id, ...change.records });
        yield* activities.add({
          accountId: id,
          clanName,
          activities: change.activities,
        });
        return { bosses: change.records, milestones: change.activities };
      });

      const add = Effect.fn("BossRecords.add")(
        (
          player: Owner,
          reported: ReportedRecords,
          options: { readonly isResync: boolean },
        ) => saveChange(player, withReported(player.bosses, reported, options)),
      );

      /**
       * On its own while the hiscores have more, as that can be of someone else:
       * then this is what is left.
       */
      const keepReport = Effect.fnUntraced(function* (
        { id, bosses, hiscores }: LockedPlayer,
        { killCounts }: ReportedRecords,
      ) {
        if (hiscores === null || hiscores.raisedFrom === null) return;
        const newKills = newKillsIn(bosses, killCounts);
        if (Record.isEmptyRecord(newKills)) return;
        yield* hiscoreGainsQueries.saveKillReports({
          accountId: id,
          reports: withKillReport(hiscores.killReports ?? [], {
            at: DateTime.formatIso(yield* DateTime.now),
            killCounts: newKills,
          }),
        });
      });

      const report = Effect.fn("BossRecords.report")(function* (
        id: AccountId,
        reported: ReportedRecords,
      ) {
        const { player, milestones } = yield* transaction(
          Effect.gen(function* () {
            const player = yield* players.lock(id);
            yield* history.closeLastDay(
              player,
              yield* currentDay,
              players.skills(id),
            );
            const { milestones } = yield* add(player, reported, {
              isResync: false,
            });
            yield* keepReport(player, reported);
            return { player, milestones };
          }),
        );

        if (milestones.length === 0) return;
        const background = yield* Background;
        const { username, accountType, clanName } = player;
        yield* background.run(
          "Posting activities",
          activityMessages.post({
            accountId: id,
            username,
            accountType,
            clanName,
            activities: milestones,
          }),
        );
      });

      const raiseKillCounts = Effect.fnUntraced(function* (
        id: AccountId,
        killCounts: Numbers,
      ) {
        const player = yield* players.lock(id);
        const { milestones } = yield* saveChange(
          player,
          withHiscores(player.bosses, killCounts),
        );
        return milestones;
      });

      const raiseFromHiscores = Effect.fn("BossRecords.raiseFromHiscores")(
        function* (player: {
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
          if (!isEntryOf(entry.value, player.skills)) return [];
          return yield* transaction(
            raiseKillCounts(player.id, getHiscoreBossKillCounts(entry.value)),
          ).pipe(
            // They can be gone by now.
            Effect.catchTag("AccountNotFound", () => Effect.succeed([])),
          );
        },
        Effect.orDie,
      );

      return BossRecords.of({ report, add, raiseFromHiscores });
    }),
  );
}
