import {
  Array,
  type Cause,
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Schema,
} from "effect";
import { SqlClient, SqlError } from "effect/sql";

import type {
  Banned,
  NotRealGame,
  Unverified,
} from "@runeprofile/contract/site/errors";
import { accountTypeOf } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";
import { withReported } from "@runeprofile/domain/boss-progress";
import {
  type Changes,
  NO_PROGRESS,
  type Progress,
  changesByLoot,
  changesIn,
  isWholeLog,
  itemDiscrepancies,
  itemGoals,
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
import * as BansSql from "../bans/bans-sql.ts";
import { FakeProfiles } from "../bans/fake-profiles.ts";
import * as BossRecordsSql from "../boss-records/boss-records-sql.ts";
import { BossRecords } from "../boss-records/boss-records.ts";
import * as ClanReportsSql from "../clans/clan-reports-sql.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { History, currentDay } from "../history/history.ts";
import { ModelFiles } from "../models/model-files.ts";
import { Names, isSameName } from "../names/names.ts";
import { Background } from "../platform/background.ts";
import { Kv, orMiss } from "../platform/kv.ts";
import { Players } from "../players/players.ts";
import { CachedProgress, progressKey } from "./progress-cache.ts";
import type { PlayerReport } from "./report.ts";
import * as SyncsSql from "./syncs-sql.ts";

type Goals = ReturnType<typeof itemGoals>;

/** For the admin site, which shows whose log doesn't match. */
const Discrepancy = Schema.Struct({
  accountId: Schema.String,
  username: Schema.String,
  items: Schema.Array(
    Schema.Struct({
      itemId: Schema.Finite,
      realQuantity: Schema.Finite,
      storedQuantity: Schema.Finite,
    }),
  ),
  detectedAt: Schema.String,
  inputItemCount: Schema.Finite,
  storedItemCount: Schema.Finite,
});

const LOST_RACES = new Set(["UniqueViolation", "DeadlockError"]);

/** Someone else took the name, or moved the same players, a moment before. */
const isLostRace = (cause: Cause.Cause<unknown>) =>
  cause.reasons.some(
    (reason) =>
      reason._tag === "Die" &&
      SqlError.isSqlError(reason.defect) &&
      LOST_RACES.has(reason.defect.reason._tag),
  );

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
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* SyncsSql.make;
      const bossRecordsQueries = yield* BossRecordsSql.make;
      const clanReportsQueries = yield* ClanReportsSql.make;
      const bansQueries = yield* BansSql.make;
      const players = yield* Players;
      const names = yield* Names;
      const history = yield* History;
      const activities = yield* Activities;
      const bossRecords = yield* BossRecords;
      const fakeProfiles = yield* FakeProfiles;
      const activityMessages = yield* ActivityMessages;
      const modelFiles = yield* ModelFiles;
      const kv = yield* Kv;

      /** Under a name that we make up. False when they have one already. */
      const createProfile = Effect.fnUntraced(function* ({
        id,
        accountType,
      }: PlayerReport) {
        const username = yield* Effect.sync(placeholderUsername);
        const created = yield* queries.create({ id, username, accountType });
        // Being let in lasts until there is a profile.
        yield* bansQueries.forgetRefusal(id);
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
      ) => {
        const combatRows = combatTiers.map(({ id, to }) => ({
          accountId,
          id,
          completedCount: to,
        }));
        return Effect.all(
          [
            ...(skills.length > 0
              ? [queries.saveSkills({ accountId, skills })]
              : []),
            ...(quests.length > 0
              ? [queries.saveQuests({ accountId, quests })]
              : []),
            ...(diaryTiers.length > 0
              ? [queries.saveDiaries({ accountId, tiers: diaryTiers })]
              : []),
            ...(items.length > 0
              ? [queries.saveItems({ accountId, items })]
              : []),
            ...(Array.isArrayNonEmpty(combatRows)
              ? [queries.saveCombatTiers(combatRows)]
              : []),
            ...(combatVarps
              ? [queries.saveCombatVarps({ accountId, varps: combatVarps })]
              : []),
          ],
          { concurrency: "unbounded", discard: true },
        );
      };

      /** Nothing for someone without a profile, unless it may make one. */
      const saveReport = Effect.fnUntraced(function* (
        report: PlayerReport,
        cached: Option.Option<typeof CachedProgress.Type>,
        goals: Goals,
        { mayCreate }: { readonly mayCreate: boolean },
      ) {
        const { id, clan } = report;
        const isNew = mayCreate && (yield* createProfile(report));
        const player = Option.getOrNull(yield* players.lock(id));
        if (player === null) return null;

        const isCached = ({
          updatedAt,
          username,
        }: typeof CachedProgress.Type) =>
          updatedAt === player.updatedAt && username === player.username;
        const before: Progress = isNew
          ? NO_PROGRESS
          : (Option.getOrNull(Option.filter(cached, isCached)) ??
            (yield* queries.findProgress(id)));

        const isResync = player.forceResync;
        // A few items say nothing of the ones that aren't among them.
        const areItemsReplaced =
          player.forceResyncItems && isWholeLog(report.items);
        const reported = changesIn(before, report, {
          profile: isResync,
          items: areItemsReplaced,
        });
        const loot = areItemsReplaced ? [] : changesByLoot(before, goals);
        const changes = { ...reported, items: [...reported.items, ...loot] };
        const bossChange = withReported(player.bosses, report, { isResync });

        const today = yield* currentDay;
        yield* history.closeLastDay(
          { ...player, id },
          today,
          Effect.succeed(before.skills),
        );

        const resolution = yield* names.resolve({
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
          username: resolution.username,
          pendingUsername: resolution.pendingUsername,
          reportedName: report.username,
          accountType: report.accountType,
          clan,
          groupName: report.groupName ?? null,
          gimGroupSize: report.groupSize,
          isResync,
          areItemsReplaced,
          today,
        });
        yield* saveChanges(id, changes);
        if (bossChange) {
          yield* bossRecordsQueries.save({
            accountId: id,
            ...bossChange.records,
          });
        }

        const added: ReadonlyArray<Activity> = [
          ...(isNew || isResync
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
        const milestones = bossChange?.activities ?? [];
        yield* activities.add({
          accountId: id,
          clanName: clan?.name ?? null,
          activities: added,
        });
        yield* activities.add({
          accountId: id,
          clanName: clan ? clan.name : player.clanName,
          activities: milestones,
        });

        return {
          isNew,
          isResync,
          before,
          progress: {
            username: resolution.username,
            updatedAt,
            ...withChanges(before, changes),
          },
          resolution,
          formerName: player.username,
          bosses: bossChange?.records ?? player.bosses,
          activities: [...added, ...milestones],
        };
      });

      const saveDiscrepancy = Effect.fnUntraced(function* (
        { id, username, items }: PlayerReport,
        before: Progress,
      ) {
        const found = itemDiscrepancies(before, items);
        if (found === null || found.items.length === 0) return;
        yield* kv.put(`item-discrepancy:${id}`, Discrepancy, {
          accountId: id,
          username,
          ...found,
          detectedAt: DateTime.formatIso(yield* DateTime.now),
        });
      });

      const saveClanReport = ({ id, clan }: PlayerReport) => {
        if (!clan) return Effect.void;
        if (!clan.name) return clanReportsQueries.forget(id);
        // Older plugins send neither.
        if (!clan.joinedOn && !clan.owner) return Effect.void;
        return clanReportsQueries.save({
          accountId: id,
          clanName: clan.name,
          joinedOn: clan.joinedOn,
          ownerName: clan.owner,
        });
      };

      const sync = Effect.fn("Syncs.sync")(function* (report: PlayerReport) {
        const { id } = report;
        const cached = yield* kv
          .get(progressKey(id), CachedProgress)
          .pipe(orMiss);
        // Decided before waiting for the lock. So when the same loot is sent
        // twice at once, the second one finds that its goals are reached.
        const goals = report.itemDeltas
          ? itemGoals(
              yield* queries.findItems(id),
              report.itemDeltas,
              report.items,
            )
          : [];
        const trySaving = (options: { readonly mayCreate: boolean }) => {
          const saving = saveReport(report, cached, goals, options).pipe(
            sql.withTransaction,
            Effect.catchTag("SqlError", Effect.die),
          );
          return Effect.catchCauseIf(saving, isLostRace, () => saving);
        };

        let saved = yield* trySaving({ mayCreate: false });
        if (saved === null) {
          yield* fakeProfiles.refuse(report);
          saved = yield* trySaving({ mayCreate: true });
        }
        if (saved === null) return yield* Effect.die("A new profile is gone");
        const { isNew, before, progress, resolution, formerName } = saved;
        const { username } = progress;

        yield* names.finish(resolution.moves);
        if (!isNew) {
          yield* Effect.catch(
            modelFiles.rename(formerName, username),
            (error) => Effect.logError("Renaming models failed", error),
          );
        }

        const background = yield* Background;
        const postToDiscord = (activities: ReadonlyArray<Activity>) =>
          activities.length === 0
            ? Effect.void
            : activityMessages.post({
                accountId: id,
                username,
                accountType: accountTypeOf(report.accountType),
                clanName: report.clan?.name ?? null,
                activities,
              });
        const postedToDiscord = yield* Effect.cached(
          postToDiscord(saved.activities),
        );
        yield* background.run("Posting activities", postedToDiscord);

        const { pendingUsername, holder, freedName } = resolution;
        yield* background.run(
          "Saving progress for the next sync",
          Effect.gen(function* () {
            yield* Effect.catch(
              kv.put(progressKey(id), CachedProgress, progress, {
                expiresIn: "1 day",
              }),
              (error) => Effect.logError("Saving progress failed", error),
            );
            // After it, as it forgets that progress when they get the name.
            if (pendingUsername !== null && holder !== null) {
              yield* names.prove(
                { id, username, pendingUsername },
                report,
                holder,
              );
            }
          }),
        );
        if (freedName !== null) {
          yield* background.run(
            "Giving away a name",
            names.grantFreed(freedName),
          );
        }
        yield* background.run("Saving a clan report", saveClanReport(report));
        if (!isNew) {
          yield* background.run(
            "Saving an item discrepancy",
            saveDiscrepancy(report, before),
          );
        }
        if (!saved.isResync) {
          const known = saved.bosses?.killCounts ?? {};
          yield* background.run(
            "Looking up kill counts",
            Effect.gen(function* () {
              const milestones = yield* bossRecords.lookUp({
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
