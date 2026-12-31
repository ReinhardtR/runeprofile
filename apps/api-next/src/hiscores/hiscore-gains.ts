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
import { highestOf, withHiscores } from "@runeprofile/domain/boss-progress";
import {
  MAX_NEWS_AGE_DAYS,
  type Verdict,
  judge,
} from "@runeprofile/domain/hiscore-checks";
import type { Hiscores as Entry } from "@runeprofile/domain/hiscores";
import { totalsAfter } from "@runeprofile/domain/history";
import { xpListOf } from "@runeprofile/domain/player-state";
import type { Numbers, Progress } from "@runeprofile/domain/progress";
import { skillActivitiesIn } from "@runeprofile/domain/progress-activities";
import { getBossKillCounts } from "@runeprofile/runescape/kc-milestones";

import { Activities } from "../activities/activities.ts";
import * as BossRecordsSql from "../boss-records/boss-records-sql.ts";
import { History, currentDay } from "../history/history.ts";
import * as Transactions from "../platform/transactions.ts";
import { type LockedPlayer, Players } from "../players/players.ts";
import * as SyncsSql from "../syncs/syncs-sql.ts";
import type { Claimed } from "./hiscore-checks-sql.ts";
import * as HiscoreGainsSql from "./hiscore-gains-sql.ts";

export type Stored =
  | {
      readonly result: "gained" | "same";
      readonly clanName: string | null;
      /** To tell Discord about. */
      readonly activities: ReadonlyArray<Activity>;
    }
  | { readonly result: Exclude<Verdict["result"], "theirs"> }
  /** They synced or changed names in the meantime. */
  | { readonly result: "synced" };

/** When we last knew all their numbers, by a sync or a check. */
const knownAt = ({ updatedAt, totalsDay, confirmedAt }: Claimed) => {
  const synced = DateTime.min(
    // An admin can change it too, but not the day the numbers are from.
    Timestamp.toDateTime(updatedAt),
    DateTime.add(DateTime.makeUnsafe(`${totalsDay}T00:00:00Z`), { days: 1 }),
  );
  return confirmedAt === null
    ? synced
    : DateTime.max(synced, Timestamp.toDateTime(confirmedAt));
};

/** What the hiscores add to players, until the plugin says otherwise. */
export class HiscoreGains extends Context.Service<
  HiscoreGains,
  {
    /** All that the hiscores know and we don't, or nothing. */
    readonly store: (claimed: Claimed, entry: Entry) => Effect.Effect<Stored>;
    /**
     * For the transaction of a sync, which has the real numbers. When those are
     * lower than what the hiscores made of them, that was someone else who took
     * over the name, and everything since the last sync goes. Except when only
     * the kill counts were too high: a plugin that reports lower ones is often
     * behind. Gives the player and their progress as they are after it.
     */
    readonly settle: (
      player: LockedPlayer,
      reported: Numbers,
      saved: Progress,
    ) => Effect.Effect<{
      readonly player: LockedPlayer;
      readonly before: Progress;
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
        claimed: Claimed,
        entry: Entry,
      ) {
        const { id } = claimed;
        const player = yield* players.lock(id);
        const isSame =
          player.updatedAt === claimed.updatedAt &&
          player.username === claimed.username &&
          player.pendingUsername === claimed.pendingUsername;
        if (!isSame) return { result: "synced" as const };

        const skills = yield* players.skills(id);
        const age = DateTime.distance(knownAt(claimed), yield* DateTime.now);
        const verdict = judge(entry, skills, Duration.toHours(age));
        if (verdict.result !== "theirs") return { result: verdict.result };
        yield* history.closeLastDayOrDie(player, yield* currentDay, skills);

        const { bosses, clanName, totalsDay } = player;
        // There is no telling when they trained a skill we had no XP for.
        const gained = verdict.skills.filter(({ from }) => from > 0);
        const kills = withHiscores(bosses, verdict.killCounts);
        const highest = highestOf(bosses);
        const hasMoreKills = Object.entries(verdict.killCounts).some(
          ([boss, count]) => count > (highest[boss] ?? count),
        );
        // Older progress still counts, but it's no news.
        const news: ReadonlyArray<Activity> =
          Duration.toDays(age) > MAX_NEWS_AGE_DAYS
            ? []
            : [
                ...skillActivitiesIn({ skills }, gained),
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
            gained.length > 0 || hasMoreKills
              ? ("gained" as const)
              : ("same" as const),
          clanName,
          activities: news,
        };
      });

      const store = Effect.fn("HiscoreGains.store")(
        (claimed: Claimed, entry: Entry) =>
          transaction(storeLocked(claimed, entry)).pipe(
            Effect.catchTag(["AccountNotFound", "Banned"], () =>
              Effect.succeed({ result: "synced" as const }),
            ),
          ),
      );

      const settle = Effect.fn("HiscoreGains.settle")(function* (
        player: LockedPlayer,
        reported: Numbers,
        saved: Progress,
      ) {
        const { id, bosses, raised } = player;
        // All zeros is a game that is still loading: the next sync can tell.
        const isLoading = !Object.values(reported).some((xp) => xp > 0);
        if (raised === null || isLoading) return { player, before: saved };

        yield* queries.forgetRaised(id);
        const settled = { ...player, raised: null };
        // Also when it's zero: that is a skill they never trained.
        const isLower = saved.skills.some(
          ({ name, xp }) => (reported[name] ?? xp) < xp,
        );
        if (!isLower) return { player: settled, before: saved };
        yield* Effect.logInfo("The hiscores were about someone else");

        yield* queries.removeActivities({
          accountId: id,
          ids: raised.activityIds,
        });
        const last = yield* history.goBackTo(id, raised.from);
        // There is nothing to go back to.
        if (Option.isNone(last)) {
          return { player: { ...settled, forceResync: true }, before: saved };
        }
        const { skills, killCounts } = totalsAfter(last.value);
        yield* queries.replaceXp({ accountId: id, xp: xpListOf(skills) });
        const before = { ...saved, skills };
        if (bosses === null) return { player: settled, before };

        // Their plugin can have told us about more since.
        const highestKillCounts = Record.union(
          killCounts,
          getBossKillCounts(bosses.killCounts),
          Math.max,
        );
        yield* queries.replaceHighestKillCounts({
          accountId: id,
          killCounts: highestKillCounts,
        });
        return {
          player: { ...settled, bosses: { ...bosses, highestKillCounts } },
          before,
        };
      });

      const reportedSkills = Effect.fn("HiscoreGains.reportedSkills")(
        function* (id: AccountId) {
          const raisedFrom = yield* queries.findRaisedFrom(id);
          const last = Option.isSome(raisedFrom)
            ? yield* history.until(id, raisedFrom.value.day)
            : Option.none();
          return Option.isSome(last)
            ? totalsAfter(last.value).skills
            : yield* players.skills(id);
        },
      );

      return HiscoreGains.of({ store, settle, reportedSkills });
    }),
  );
}
