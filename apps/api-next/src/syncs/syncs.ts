import {
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Record,
  Schema,
} from "effect";

import type {
  Banned,
  NotRealGame,
  Unverified,
} from "@runeprofile/contract/site/errors";
import { accountTypeOf } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import {
  type Changes,
  NO_PROGRESS,
  type Progress,
  changesByLoot,
  changesIn,
  isLoading,
  isWholeLog,
  itemDiscrepancies,
  itemGoals,
  loggedIn,
  withChanges,
} from "@runeprofile/domain/progress";
import {
  activitiesIn,
  petsAmong,
} from "@runeprofile/domain/progress-activities";
import { toCombatAchievementAccount } from "@runeprofile/runescape/combat-achievements";
import {
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape/usernames";

import { Activities } from "../activities/activities.ts";
import { FakeProfiles } from "../bans/fake-profiles.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import { ClanReports } from "../clans/clan-reports.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { HiscoreGains } from "../hiscores/hiscore-gains.ts";
import { History, currentDay } from "../history/history.ts";
import { Models } from "../models/models.ts";
import { Names, isSameName } from "../names/names.ts";
import { runInBackground } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import { type LockedPlayer, Players } from "../players/players.ts";
import { Discrepancy, discrepancyKey } from "./item-discrepancies.ts";
import { CachedProgress, progressKey } from "./progress-cache.ts";
import type { PlayerReport } from "./report.ts";
import * as SyncsSql from "./syncs-sql.ts";

const isSameActivity = Schema.toEquivalence(Activity);

type Goals = ReturnType<typeof itemGoals>;

/** The hiscores have their numbers, and don't change what is in KV. */
const isRaised = ({ hiscores }: LockedPlayer) =>
  hiscores !== null && hiscores.raisedFrom !== null;

/** What the plugin sends about a player, now and then while they play. */
export class Syncs extends Context.Service<
  Syncs,
  {
    readonly sync: (
      report: PlayerReport,
    ) => Effect.Effect<
      { readonly created: boolean; readonly activities: number },
      Banned | NotRealGame | Unverified
    >;
  }
>()("runeprofile/Syncs") {
  static readonly layer = Layer.effect(
    Syncs,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* SyncsSql.make;
      const players = yield* Players;
      const names = yield* Names;
      const history = yield* History;
      const hiscoreGains = yield* HiscoreGains;
      const activities = yield* Activities;
      const bossRecords = yield* BossRecords;
      const fakeProfiles = yield* FakeProfiles;
      const clanReports = yield* ClanReports;
      const activityMessages = yield* ActivityMessages;
      const models = yield* Models;
      const kv = yield* Kv;

      /** Under a name that we make up. False when they have one already. */
      const createProfile = Effect.fnUntraced(function* ({
        id,
        accountType,
      }: PlayerReport) {
        const username = yield* Effect.sync(placeholderUsername);
        yield* players.lockId(id);
        const created = yield* queries.create({ id, username, accountType });
        yield* fakeProfiles.forget(id);
        return Option.isSome(created);
      });

      const saveChanges = (
        accountId: PlayerReport["id"],
        {
          skills,
          quests,
          diaryTiers,
          items,
          combatTiers,
          combatVarps,
        }: Changes,
      ) =>
        Effect.all(
          [
            skills.length > 0
              ? queries.saveSkills({ accountId, skills })
              : Effect.void,
            quests.length > 0
              ? queries.saveQuests({ accountId, quests })
              : Effect.void,
            diaryTiers.length > 0
              ? queries.saveDiaries({ accountId, tiers: diaryTiers })
              : Effect.void,
            items.length > 0
              ? queries.saveItems({ accountId, items })
              : Effect.void,
            combatTiers.length > 0
              ? queries.saveCombatTiers({ accountId, tiers: combatTiers })
              : Effect.void,
            combatVarps
              ? queries.saveCombatVarps({ accountId, varps: combatVarps })
              : Effect.void,
          ],
          { concurrency: "unbounded", discard: true },
        );

      const saveReport = Effect.fnUntraced(function* (
        report: PlayerReport,
        cached: Option.Option<CachedProgress>,
        goals: Goals,
        { mayCreate }: { readonly mayCreate: boolean },
      ) {
        const { id, clan } = report;
        const isNew = mayCreate && (yield* createProfile(report));
        const locked = yield* players.lock(id);

        const isCached = ({ updatedAt, username }: CachedProgress) =>
          updatedAt === locked.updatedAt &&
          username === locked.username &&
          // An admin may have changed something, which `updatedAt` doesn't say.
          !locked.forceResync &&
          !locked.forceResyncItems &&
          !isRaised(locked);
        const { player, before, missed, wasPosted } =
          yield* hiscoreGains.confirmOrTakeBack(
            locked,
            report.skills,
            isNew
              ? NO_PROGRESS
              : (Option.getOrNull(Option.filter(cached, isCached)) ??
                  (yield* queries.findProgress(id))),
          );

        const hasNumbers = !isLoading(report.skills);
        // Until then it waits, and nothing is news.
        const isResync = player.forceResync && hasNumbers;
        // A few items say nothing of the ones that aren't among them. A small
        // log is all of it when nothing of ours is missing. One item is news.
        const areItemsReplaced =
          player.forceResyncItems &&
          (isWholeLog(report.items) ||
            (loggedIn(report.items) > 1 &&
              before.items.every(
                ({ id, quantity }) =>
                  quantity <= 0 || (report.items[id] ?? 0) > 0,
              )));
        const reported = changesIn(before, report, {
          profile: isResync,
          items: areItemsReplaced,
        });
        const isLower = reported.skills.some(({ from, to }) => to < from);
        const loot = areItemsReplaced ? [] : changesByLoot(before, goals);
        const changes = { ...reported, items: [...reported.items, ...loot] };

        const today = yield* currentDay;
        if (hasNumbers) {
          yield* history.closeLastDay(
            player,
            today,
            Effect.succeed(before.skills),
          );
        }

        // Their first sync was while the game was loading, so all of it is old.
        const isFirstXp = before.skills.length === 0;

        const decision = yield* names.decide({
          id,
          current: player.username,
          reported: report.username,
        });
        const lastName =
          player.reportedName ?? player.pendingUsername ?? player.username;
        if (
          !isSameName(lastName, report.username) &&
          !isPlaceholderUsername(lastName)
        ) {
          yield* queries.saveNameChange({
            accountId: id,
            oldName: lastName,
            newName: report.username,
          });
        }

        const { updatedAt } = yield* queries.update({
          id,
          username: decision.username,
          pendingUsername: decision.pendingUsername,
          reportedName: report.username,
          accountType: report.accountType,
          clan,
          groupName: report.groupName ?? null,
          gimGroupSize: report.groupSize,
          isResync,
          areItemsReplaced,
          today: hasNumbers ? today : null,
        });
        yield* saveChanges(id, changes);

        const added: ReadonlyArray<Activity> = [
          ...(isNew || player.forceResync || isFirstXp
            ? []
            : activitiesIn(
                before,
                reported,
                toCombatAchievementAccount({
                  accountType: report.accountType,
                  gimGroupSize:
                    report.groupSize === undefined
                      ? player.gimGroupSize
                      : report.groupSize,
                }),
                { areItemsReplaced },
              )),
          ...petsAmong(loot),
        ];
        yield* activities.add({
          accountId: id,
          clanName: clan?.name ?? null,
          activities: added,
        });
        // Kill counts are from the same day as the XP, so they wait for it.
        const { bosses, milestones } = hasNumbers
          ? yield* bossRecords.add(
              clan ? { ...player, clanName: clan.name } : player,
              report,
              { isResync, isLower },
            )
          : { bosses: player.bosses, milestones: [] };

        return {
          isNew,
          areItemsReplaced,
          wasResyncAsked: player.forceResync,
          isSettled: !isRaised(player),
          before,
          progress: {
            username: decision.username,
            updatedAt,
            ...withChanges(before, changes),
          },
          decision,
          formerName: player.username,
          bosses,
          activities: [...missed, ...added, ...milestones],
          wasPosted,
        };
      });

      const saveDiscrepancy = Effect.fnUntraced(function* (
        { id, username, items }: PlayerReport,
        before: Progress,
      ) {
        const found = itemDiscrepancies(before, items);
        if (found === null) return;
        const key = discrepancyKey(id);
        if (found.items.length === 0) {
          // It can be from before they got the items.
          const old = yield* kv.get(key, Discrepancy).pipe(orMiss);
          if (Option.isSome(old)) yield* kv.remove(key);
          return;
        }
        yield* kv.put(key, Discrepancy, {
          accountId: id,
          username,
          ...found,
          detectedAt: DateTime.formatIso(yield* DateTime.now),
        });
      });

      const sync = Effect.fn("Syncs.sync")(function* (report: PlayerReport) {
        const { id, itemDeltas = {} } = report;
        const cached = yield* kv
          .get(progressKey(id), CachedProgress)
          .pipe(orMiss);
        // Decided before waiting for the lock. So when the same loot is sent
        // twice at once, the second one finds that its goals are reached.
        const goals = Record.isEmptyReadonlyRecord(itemDeltas)
          ? []
          : itemGoals(yield* queries.findItems(id), itemDeltas, report.items);
        const trySaving = (options: { readonly mayCreate: boolean }) =>
          transaction(saveReport(report, cached, goals, options));

        const saved = yield* Effect.catchTag(
          trySaving({ mayCreate: false }),
          "AccountNotFound",
          () =>
            fakeProfiles
              .refuse(report)
              .pipe(
                Effect.andThen(trySaving({ mayCreate: true })),
                Effect.catchTag("AccountNotFound", Effect.die),
              ),
        );
        const { isNew, before, progress, decision, formerName } = saved;
        const { username } = progress;

        yield* names.moveFiles(decision.moves);
        if (!isNew) {
          yield* Effect.ignore(models.rename(formerName, username), {
            log: "Error",
            message: "Renaming models failed",
          });
        }

        const postToDiscord = (activities: ReadonlyArray<Activity>) => {
          const news = activities.filter(
            (activity) =>
              !saved.wasPosted.some((known) => isSameActivity(known, activity)),
          );
          return news.length === 0
            ? Effect.void
            : activityMessages.post({
                accountId: id,
                username,
                accountType: accountTypeOf(report.accountType),
                clanName: report.clan?.name ?? null,
                activities: news,
              });
        };
        const postedToDiscord = yield* Effect.cached(
          postToDiscord(saved.activities),
        );
        yield* runInBackground("Posting activities", postedToDiscord);

        const { pendingUsername, holder, freedName } = decision;
        yield* runInBackground(
          "Saving progress for the next sync",
          Effect.gen(function* () {
            // Otherwise it can still turn out to be someone else's.
            if (saved.isSettled) {
              yield* Effect.ignore(
                kv.put(progressKey(id), CachedProgress, progress, {
                  expiresIn: "1 day",
                }),
                { log: "Error", message: "Saving progress failed" },
              );
            }
            // After it, as it forgets that progress when they get the name.
            if (pendingUsername !== null && holder !== null) {
              yield* names.takeWithProof(
                { id, username, pendingUsername },
                report,
                holder,
              );
            }
          }),
        );
        if (freedName !== null) {
          yield* runInBackground(
            "Giving away a name",
            names.grantFreed(freedName),
          );
        }
        if (report.clan) {
          yield* runInBackground(
            "Saving a clan report",
            clanReports.save(id, report.clan),
          );
        }
        if (!isNew) {
          yield* runInBackground(
            "Saving an item discrepancy",
            // Then nothing is left that isn't in the log.
            saveDiscrepancy(report, saved.areItemsReplaced ? progress : before),
          );
        }
        if (!saved.wasResyncAsked) {
          const known = saved.bosses?.killCounts ?? {};
          yield* runInBackground(
            "Looking up kill counts",
            Effect.gen(function* () {
              const milestones = yield* bossRecords.raiseFromHiscores({
                ...report,
                killCounts: [report.killCounts, known],
              });
              // One at a time: drawing cards side by side runs out of memory.
              yield* Effect.exit(postedToDiscord);
              yield* postToDiscord(milestones);
            }),
          );
        }
        return { created: isNew, activities: saved.activities.length };
      });

      return Syncs.of({ sync });
    }),
  );
}
