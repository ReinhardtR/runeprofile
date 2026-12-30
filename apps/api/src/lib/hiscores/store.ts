import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  activities,
  bossRecords,
  hiscoreChecks,
  playerHistory,
  playerSkills,
} from "@runeprofile/db";
import {
  ActivityEvent,
  ActivityEventType,
  METRIC_NAMES,
  isBossMetric,
} from "@runeprofile/runescape";

import { addActivities } from "~/lib/activity-log/add-activities";
import {
  checkLevelUpEvents,
  checkMaxedEvent,
  checkXpMilestoneEvents,
} from "~/lib/activity-log/check-activity-events";
import { recordHiscoreKillCounts } from "~/lib/boss-records/boss-records";
import type { Judgement } from "~/lib/hiscores/judge";
import {
  closeLastDay,
  getKnownTotals,
  getToday,
  lockAccount,
} from "~/lib/history/player-history";
import { deleteDiffProfileCache } from "~/lib/profiles/diff-cache";
import { listSkills, savePlayerSkills } from "~/lib/profiles/player-skills";

const DAY_MS = 86_400_000;

// Older progress still counts, but it's no news: see `raiseToHiscores`.
const MAX_NEWS_AGE_DAYS = 7;

/** What `raiseToHiscores` can log. */
const LOGGED_TYPES = [
  ActivityEventType.LEVEL_UP,
  ActivityEventType.XP_MILESTONE,
  ActivityEventType.MAXED,
  ActivityEventType.KC_MILESTONE,
];

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Theirs = Extract<Judgement, { result: "theirs" }>;

/**
 * Stores what the hiscores know and we didn't. Only call it with numbers that
 * are theirs: see `judgeHiscores`. Gives the activities to post, which there
 * are none of when our last numbers are too old for it to be news.
 *
 * All or nothing, so a check that failed can be done again.
 */
export async function raiseToHiscores(
  db: Database,
  kv: KVNamespace,
  player: { id: string; totalsDay: string },
  { skills, killCounts }: Theirs,
): Promise<{ hasGained: boolean; activities: ActivityEvent[] }> {
  const today = getToday();
  const isNews =
    Date.parse(today) - Date.parse(player.totalsDay) <=
    MAX_NEWS_AGE_DAYS * DAY_MS;

  const { hasRaised, ...result } = await db.transaction(async (tx) => {
    await closeLastDay(tx, player.id, today);

    const before = await getSkills(tx, player.id);
    const updates = skills.flatMap(({ name, xp }) => {
      const oldXp = before.find((skill) => skill.name === name)?.xp ?? 0;
      return xp > oldXp ? [{ name, xp, oldXp }] : [];
    });
    await savePlayerSkills(tx, player.id, updates);

    // There is no telling when they trained a skill we had no XP for.
    const gained = updates.filter(({ oldXp }) => oldXp > 0);
    const news = isNews ? gained : [];
    const maxed = checkMaxedEvent(before, news);
    const activities: ActivityEvent[] = [
      ...checkLevelUpEvents(news),
      ...checkXpMilestoneEvents(news),
      ...(maxed ? [maxed] : []),
    ];
    if (activities.length > 0)
      await addActivities(tx, { accountId: player.id, activities });

    const kills = await recordHiscoreKillCounts(tx, player.id, killCounts, {
      logMilestones: isNews,
    });
    const hasRaised = updates.length > 0 || kills.hasRaised;
    if (hasRaised) await markRaised(tx, player);
    return {
      hasRaised,
      hasGained: gained.length > 0 || kills.hasGained,
      activities: [...activities, ...kills.events],
    };
  });

  // The next sync has to compare with the new numbers. By then this would have
  // run out by itself too.
  if (hasRaised) {
    await deleteDiffProfileCache(kv, player.id).catch((error) => {
      console.error("Failed to delete diff cache:", error);
    });
  }
  return result;
}

const getSkills = async (tx: Transaction, accountId: string) =>
  listSkills(
    await tx.query.playerSkills.findFirst({
      where: eq(playerSkills.accountId, accountId),
      columns: { xp: true },
    }),
  );

/** Remembers which numbers were still from the plugin, for `settleRaised`. */
const markRaised = (
  tx: Transaction,
  player: { id: string; totalsDay: string },
) =>
  tx
    .insert(hiscoreChecks)
    .values({ accountId: player.id, raisedFrom: player.totalsDay })
    .onConflictDoUpdate({
      target: hiscoreChecks.accountId,
      set: { raisedFrom: player.totalsDay },
      setWhere: isNull(hiscoreChecks.raisedFrom),
    });

/**
 * A sync has the real numbers. When those are lower than what the hiscores made
 * of them, that was someone else who took over the name, and everything since
 * the last sync goes.
 *
 * Returns if the stored numbers are other ones now, so what was compared with
 * them has to be compared again.
 */
export async function settleRaised(
  db: Database,
  accountId: string,
  synced: Record<string, number>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [account] = await lockAccount(tx, accountId);
    const check = await tx.query.hiscoreChecks.findFirst({
      where: eq(hiscoreChecks.accountId, accountId),
      columns: { raisedFrom: true },
    });
    // Another sync was just before this one.
    if (!account || !check?.raisedFrom) return true;
    const { raisedFrom } = check;
    await tx
      .update(hiscoreChecks)
      .set({ raisedFrom: null })
      .where(eq(hiscoreChecks.accountId, accountId));

    // All zeros is a game that is still loading. Otherwise it's a skill they
    // never trained.
    const isLoaded = Object.values(synced).some((xp) => xp > 0);
    const isLower = (await getSkills(tx, accountId)).some(
      ({ name, xp }) => synced[name] !== undefined && synced[name] < xp,
    );
    if (!isLoaded || !isLower) return false;
    console.log({ event: "hiscores_were_someone_else", account_id: accountId });

    // A check is never within a day of a sync, so these aren't the sync's own.
    await tx
      .delete(activities)
      .where(
        and(
          eq(activities.accountId, accountId),
          inArray(activities.type, LOGGED_TYPES),
          sql`${activities.createdAt} > ${account.updatedAt}::timestamp + interval '1 day'`,
        ),
      );

    const month = `${raisedFrom.slice(0, 7)}-01`;
    const [last] = await tx
      .select()
      .from(playerHistory)
      .where(
        and(
          eq(playerHistory.accountId, accountId),
          sql`${playerHistory.month} <= ${month}`,
        ),
      )
      .orderBy(sql`${playerHistory.month} desc`)
      .limit(1);
    // Nothing to go back to, so leave it to a force resync.
    if (!last) {
      await tx
        .update(accounts)
        .set({ forceResync: true, updatedAt: sql`${accounts.updatedAt}` })
        .where(eq(accounts.id, accountId));
      return true;
    }

    const isKept = (day: number) =>
      last.month < month || day <= Number(raisedFrom.slice(8));
    const kept = {
      days: last.days.filter(isKept),
      metrics: last.metrics.filter((_, i) => isKept(last.days[i]!)),
      totals: last.totals.filter((_, i) => isKept(last.days[i]!)),
    };
    await tx
      .delete(playerHistory)
      .where(
        and(
          eq(playerHistory.accountId, accountId),
          gt(playerHistory.month, last.month),
        ),
      );
    await tx
      .update(playerHistory)
      .set(kept)
      .where(
        and(
          eq(playerHistory.accountId, accountId),
          eq(playerHistory.month, last.month),
        ),
      );

    const totals = [...getKnownTotals(kept)].map(([metric, total]) => ({
      metric,
      name: METRIC_NAMES.get(metric)!,
      total,
    }));
    await tx.delete(playerSkills).where(eq(playerSkills.accountId, accountId));
    await savePlayerSkills(
      tx,
      accountId,
      totals.flatMap(({ metric, name, total }) =>
        isBossMetric(metric) ? [] : [{ name, xp: total }],
      ),
    );
    await tx
      .update(bossRecords)
      .set({
        highestKillCounts: Object.fromEntries(
          totals.flatMap(({ metric, name, total }) =>
            isBossMetric(metric) ? [[name, total]] : [],
          ),
        ),
        updatedAt: sql`${bossRecords.updatedAt}`,
      })
      .where(eq(bossRecords.accountId, accountId));
    return true;
  });
}
