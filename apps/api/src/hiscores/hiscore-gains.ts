import {
  Context,
  DateTime,
  Duration,
  Effect,
  Layer,
  Option,
  Record,
} from "effect";

import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";
import {
  highestKillCountsOf,
  milestonesBetween,
  withHiscores,
} from "@runeprofile/domain/boss-progress";
import {
  MAX_NEWS_AGE_DAYS,
  type Verdict,
  judgeEntry,
} from "@runeprofile/domain/hiscore-checks";
import type { HiscoreEntry } from "@runeprofile/domain/hiscores";
import { totalsAfter } from "@runeprofile/domain/history";
import { xpListOf } from "@runeprofile/domain/player-state";
import type { Numbers, Progress } from "@runeprofile/domain/progress";
import { skillActivitiesIn } from "@runeprofile/domain/progress-activities";
import { getBossKillCounts } from "@runeprofile/runescape/kc-milestones";

import { Activities } from "../activities/activities.ts";
import * as BossRecordsSql from "../boss-records/boss-records-sql.ts";
import { History, currentDay } from "../history/history.ts";
import * as Transactions from "../platform/transactions.ts";
import type { HiscoreState } from "../players/players-sql.ts";
import { type LockedPlayer, Players } from "../players/players.ts";
import * as SyncsSql from "../syncs/syncs-sql.ts";
import { type ClaimedCheck, SOMEONE_ELSE } from "./hiscore-checks-sql.ts";
import * as HiscoreGainsSql from "./hiscore-gains-sql.ts";

export type StoreOutcome =
  | {
      readonly result: "gained" | "same";
      readonly clanName: string | null;
      /** To tell Discord about. */
      readonly activities: ReadonlyArray<Activity>;
    }
  | { readonly result: Exclude<Verdict["result"], "theirs"> }
  /** They synced or changed names in the meantime. */
  | { readonly result: "synced" }
  /** The plugin sent kill counts in the meantime. */
  | { readonly result: "not_today" };

const onlyHighest = (highestKillCounts: Numbers) => ({
  killCounts: {},
  personalBests: {},
  highestKillCounts,
});

const isSameAs =
  (milestone: { readonly boss: string; readonly kc: number }) =>
  ({ boss, kc }: { readonly boss: string; readonly kc: number }) =>
    boss === milestone.boss && kc === milestone.kc;

const NOTHING: ReturnType<typeof totalsAfter> = { skills: [], killCounts: {} };

/** When we last knew their XP, by a sync or a check. */
const knownAt = (claimed: ClaimedCheck) => {
  const { updatedAt, xpKnownAt, confirmedAt, totalsDay } = claimed;
  const known = Timestamp.toDateTime(xpKnownAt ?? updatedAt);
  return DateTime.min(
    // All that there is for a check from before we kept track of it.
    confirmedAt === null
      ? known
      : DateTime.max(known, Timestamp.toDateTime(confirmedAt)),
    // And for a sync without any XP from before that.
    DateTime.add(DateTime.makeUnsafe(`${totalsDay}T00:00:00Z`), { days: 1 }),
  );
};

/** What the hiscores add to players, until the plugin says otherwise. */
export class HiscoreGains extends Context.Service<
  HiscoreGains,
  {
    /** All that the hiscores know and we don't, or nothing. */
    readonly store: (
      claimed: ClaimedCheck,
      entry: HiscoreEntry,
    ) => Effect.Effect<StoreOutcome>;
    /**
     * For the transaction of a sync, which has the real numbers. When those are
     * lower than what the hiscores made of them, that was someone else who took
     * over the name, and everything since the last sync goes. Except when only
     * the kill counts were too high: a plugin that reports lower ones is often
     * behind. Gives the player and their progress as they are after it.
     */
    readonly confirmOrTakeBack: (
      player: LockedPlayer,
      reported: Numbers,
      saved: Progress,
    ) => Effect.Effect<{
      readonly player: LockedPlayer;
      readonly before: Progress;
      /** Milestones that the plugin told, but that looked passed already. */
      readonly missed: ReadonlyArray<Activity>;
      /** What Discord heard about them before we took it back. */
      readonly wasPosted: ReadonlyArray<Activity>;
    }>;
    /** The XP that the plugin sent itself. */
    readonly reportedSkills: (
      id: AccountId,
    ) => Effect.Effect<Progress["skills"]>;
  }
>()("runeprofile/HiscoreGains") {
  static readonly layer = Layer.effect(
    HiscoreGains,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* HiscoreGainsSql.make;
      const syncsQueries = yield* SyncsSql.make;
      const bossRecordsQueries = yield* BossRecordsSql.make;
      const players = yield* Players;
      const activities = yield* Activities;
      const history = yield* History;

      const storeLocked = Effect.fnUntraced(function* (
        claimed: ClaimedCheck,
        entry: HiscoreEntry,
      ) {
        const { id } = claimed;
        const player = yield* players.lock(id);
        const isSame =
          player.updatedAt === claimed.updatedAt &&
          player.username === claimed.username &&
          player.pendingUsername === claimed.pendingUsername;
        if (!isSame) return { result: "synced" as const };
        // There would be no going back to the day before the check.
        if (player.totalsDay !== claimed.totalsDay) {
          return { result: "not_today" as const };
        }

        const skills = yield* players.skills(id);
        const age = DateTime.distance(knownAt(claimed), yield* DateTime.now);
        const verdict = judgeEntry(entry, skills, Duration.toHours(age));
        if (verdict.result !== "theirs") return { result: verdict.result };
        yield* history.closeLastDayOrDie(player, yield* currentDay, skills);

        const { bosses, clanName, totalsDay } = player;
        const kills = withHiscores(bosses, verdict.killCounts);
        const highest = highestKillCountsOf(bosses);
        const hasMoreKills = Object.entries(verdict.killCounts).some(
          ([boss, count]) => count > (highest[boss] ?? count),
        );
        // Older progress still counts, but it's no news. Nor is what can be of
        // someone else, as their numbers were before.
        const isNews =
          claimed.misses !== SOMEONE_ELSE &&
          Duration.toDays(age) <= MAX_NEWS_AGE_DAYS;
        const news: ReadonlyArray<Activity> = !isNews
          ? []
          : [
              ...skillActivitiesIn({ skills }, verdict.gained),
              ...(kills?.activities ?? []),
            ];
        if (verdict.skills.length > 0) {
          yield* syncsQueries.saveSkills({
            accountId: id,
            skills: verdict.skills,
          });
        }
        if (kills !== null) {
          yield* bossRecordsQueries.save({ accountId: id, ...kills.records });
        }
        if (verdict.skills.length > 0 || kills !== null) {
          const activityIds = yield* activities.add({
            accountId: id,
            clanName,
            activities: news,
          });
          yield* queries.saveRaised({
            accountId: id,
            from: totalsDay,
            activityIds,
          });
        }
        return {
          result:
            verdict.gained.length > 0 || hasMoreKills
              ? ("gained" as const)
              : ("same" as const),
          clanName,
          activities: news,
        };
      });

      const store = Effect.fn("HiscoreGains.store")(
        (claimed: ClaimedCheck, entry: HiscoreEntry) =>
          transaction(storeLocked(claimed, entry)).pipe(
            Effect.catchTag(["AccountNotFound", "Banned"], () =>
              Effect.succeed({ result: "synced" as const }),
            ),
          ),
      );

      /**
       * Everything that the hiscores added after this day. What the plugin told
       * since is added again, as if nobody had looked.
       */
      const takeBack = Effect.fnUntraced(function* (
        { id, clanName, bosses }: LockedPlayer,
        since: string,
        { activityIds, killReports }: HiscoreState,
      ) {
        const { skills, killCounts } = Option.match(
          yield* history.forgetAfter(id, since),
          { onNone: () => NOTHING, onSome: totalsAfter },
        );
        yield* queries.replaceXp({ accountId: id, xp: xpListOf(skills) });

        const wasPosted = yield* queries.removeActivities({
          accountId: id,
          ids: activityIds,
        });
        const isLogged = yield* queries.findKillMilestones({
          accountId: id,
          since,
        });
        const now = yield* DateTime.now;
        let totalsDay = since;
        let highest: Numbers = killCounts;
        const missed: Array<Activity> = [];
        for (const { at, killCounts } of killReports ?? []) {
          const day = at.slice(0, 10);
          yield* history.closeLastDayOrDie(
            { id, totalsDay, bosses: onlyHighest(highest) },
            day,
            skills,
          );
          const milestones = milestonesBetween(highest, killCounts).filter(
            // Whoever had more passed fewer of them.
            ({ data }) => !isLogged.some(isSameAs(data)),
          );
          yield* activities.add({
            accountId: id,
            clanName,
            activities: milestones,
            at,
          });
          const age = DateTime.distance(DateTime.makeUnsafe(at), now);
          if (Duration.toDays(age) <= MAX_NEWS_AGE_DAYS) {
            missed.push(...milestones);
          }
          totalsDay = day;
          highest = Record.union(highest, killCounts, Math.max);
        }

        const highestKillCounts = Record.union(
          highest,
          getBossKillCounts(bosses?.killCounts ?? {}),
          Math.max,
        );
        yield* queries.replaceHighestKillCounts({
          accountId: id,
          killCounts: highestKillCounts,
        });
        return {
          skills,
          totalsDay,
          bosses: bosses && { ...bosses, highestKillCounts },
          missed,
          wasPosted,
        };
      });

      const confirmOrTakeBack = Effect.fn("HiscoreGains.confirmOrTakeBack")(
        function* (player: LockedPlayer, reported: Numbers, saved: Progress) {
          const { id, hiscores } = player;
          // Without any XP the game is still loading: the next sync can tell.
          const hasXp = Object.values(reported).some((xp) => xp > 0);
          if (hiscores === null || !hasXp) {
            return { player, before: saved, missed: [], wasPosted: [] };
          }
          yield* queries.forgetRaised(id);
          const settled = { ...player, hiscores: null };
          // Also when it's zero: that is a skill they never trained.
          const isLower = saved.skills.some(
            ({ name, xp }) => (reported[name] ?? xp) < xp,
          );
          if (hiscores.raisedFrom === null || !isLower) {
            return {
              player: settled,
              before: saved,
              missed: [],
              wasPosted: [],
            };
          }
          yield* Effect.logInfo("The hiscores were about someone else");
          const { skills, missed, wasPosted, ...before } = yield* takeBack(
            player,
            hiscores.raisedFrom,
            hiscores,
          );
          return {
            player: {
              ...settled,
              ...before,
              // All of it would be news otherwise.
              forceResync: player.forceResync || skills.length === 0,
            },
            before: { ...saved, skills },
            missed,
            wasPosted,
          };
        },
      );

      const reportedSkills = Effect.fn("HiscoreGains.reportedSkills")(
        function* (id: AccountId) {
          const raisedFrom = yield* queries.findRaisedFrom(id);
          if (Option.isNone(raisedFrom)) return yield* players.skills(id);
          const last = yield* history.lastMonthUntil(id, raisedFrom.value.day);
          return Option.isSome(last) ? totalsAfter(last.value).skills : [];
        },
      );

      return HiscoreGains.of({ store, confirmOrTakeBack, reportedSkills });
    }),
  );
}
