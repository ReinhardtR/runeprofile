import { and, eq, gt, inArray, sql } from "drizzle-orm";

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
  METRIC_NAMES,
  getBossKillCounts,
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
import { WEEKLY } from "~/lib/hiscores/schedule";
import {
  closeLastDay,
  getKnownTotals,
  getToday,
  lockAccount,
} from "~/lib/history/player-history";
import { deleteDiffProfileCache } from "~/lib/profiles/diff-cache";
import {
  getPlayerSkills,
  listSkills,
  savePlayerSkills,
} from "~/lib/profiles/player-skills";

const DAY_MS = 86_400_000;

// Older progress still counts, but it's no news: see `raiseToHiscores`.
// A week, and time for the weekly check to have its turn.
const MAX_NEWS_AGE_DAYS = WEEKLY + 1;

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Theirs = Extract<Judgement, { result: "theirs" }>;
export type CheckedPlayer = {
  id: string;
  username: string;
  pendingUsername: string | null;
  updatedAt: string;
  totalsDay: string;
  /** When we last knew all their numbers, by a sync or a check. */
  knownAt: number;
};

/**
 * Stores what the hiscores know and we didn't. Only call it with numbers that
 * are theirs: see `judgeHiscores`. Gives the activities to post, which there
 * are none of when our last numbers are too old for it to be news.
 *
 * All or nothing, so a check that failed can be done again. Null when they
 * synced or changed names during the lookup, and nothing was stored.
 */
export async function raiseToHiscores(
  db: Database,
  kv: KVNamespace,
  player: CheckedPlayer,
  { skills, killCounts }: Theirs,
): Promise<{ hasGained: boolean; activities: ActivityEvent[] } | null> {
  const today = getToday();
  const isNews = Date.now() - player.knownAt <= MAX_NEWS_AGE_DAYS * DAY_MS;

  const raised = await db.transaction(async (tx) => {
    const [account] = await lockAccount(tx, player.id);
    if (
      account?.updatedAt !== player.updatedAt ||
      account.username !== player.username ||
      account.pendingUsername !== player.pendingUsername
    )
      return null;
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
    const kills = await recordHiscoreKillCounts(tx, player.id, killCounts, {
      logMilestones: false,
    });
    const activities: ActivityEvent[] = [
      ...checkLevelUpEvents(news),
      ...checkXpMilestoneEvents(news),
      ...(maxed ? [maxed] : []),
      ...(isNews ? kills.events : []),
    ];
    const activityIds =
      activities.length > 0
        ? await addActivities(tx, { accountId: player.id, activities })
        : [];

    const hasRaised = updates.length > 0 || kills.hasRaised;
    if (hasRaised) await markRaised(tx, player, activityIds);
    return {
      hasRaised,
      hasGained: gained.length > 0 || kills.hasGained,
      activities,
    };
  });
  if (!raised) return null;

  // The next sync has to compare with the new numbers. By then this would have
  // run out by itself too.
  if (raised.hasRaised) {
    await deleteDiffProfileCache(kv, player.id).catch((error) => {
      console.error("Failed to delete diff cache:", error);
    });
  }
  return { hasGained: raised.hasGained, activities: raised.activities };
}

const getSkills = async (tx: Transaction, accountId: string) =>
  listSkills(
    await tx.query.playerSkills.findFirst({
      where: eq(playerSkills.accountId, accountId),
      columns: { xp: true },
    }),
  );

/** Remembers what to go back to, and what to take back: see `settleRaised`. */
const markRaised = (
  tx: Transaction,
  player: { id: string; totalsDay: string },
  activityIds: string[],
) =>
  tx
    .insert(hiscoreChecks)
    .values({
      accountId: player.id,
      raisedFrom: player.totalsDay,
      activityIds,
    })
    .onConflictDoUpdate({
      target: hiscoreChecks.accountId,
      set: {
        raisedFrom: sql`coalesce(${hiscoreChecks.raisedFrom}, excluded.raised_from)`,
        activityIds: sql`${hiscoreChecks.activityIds} || excluded.activity_ids`,
      },
    });

/** A check stored new numbers after this sync read the ones to compare with. */
export class RaisedMeanwhileError extends Error {}

/**
 * For in the transaction of a sync that saw nothing to settle, behind the lock
 * on the player.
 */
export async function assertNotRaised(
  tx: Pick<Database, "select">,
  accountId: string,
) {
  const [check] = await tx
    .select({ raisedFrom: hiscoreChecks.raisedFrom })
    .from(hiscoreChecks)
    .where(eq(hiscoreChecks.accountId, accountId));
  if (check?.raisedFrom) throw new RaisedMeanwhileError();
}

type History = Pick<
  typeof playerHistory.$inferSelect,
  "month" | "days" | "metrics" | "totals"
>;

/** The last month a player has history of, up to and including a day. */
async function getHistoryUntil(
  db: Pick<Database, "select">,
  accountId: string,
  day: string,
): Promise<History | null> {
  const month = `${day.slice(0, 7)}-01`;
  const [last] = await db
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
  if (!last) return null;
  const isKept = (_: number, i: number) =>
    last.month < month || last.days[i]! <= Number(day.slice(8));
  return {
    month: last.month,
    days: last.days.filter(isKept),
    metrics: last.metrics.filter(isKept),
    totals: last.totals.filter(isKept),
  };
}

const getSkillsOf = (history: History) =>
  [...getKnownTotals(history)].flatMap(([metric, xp]) =>
    isBossMetric(metric) ? [] : [{ name: METRIC_NAMES.get(metric)!, xp }],
  );

/** The XP the plugin sent itself, without what the hiscores made of it since. */
export async function getSyncedSkills(db: Database, accountId: string) {
  const check = await db.query.hiscoreChecks.findFirst({
    where: eq(hiscoreChecks.accountId, accountId),
    columns: { raisedFrom: true },
  });
  const history = check?.raisedFrom
    ? await getHistoryUntil(db, accountId, check.raisedFrom)
    : null;
  return history ? getSkillsOf(history) : getPlayerSkills(db, accountId);
}

/**
 * A sync has the real numbers. When those are lower than what the hiscores made
 * of them, that was someone else who took over the name, and everything since
 * the last sync goes. Except when the player has more XP by now, and only the
 * kill counts were too high: a plugin that reports lower ones is often behind.
 *
 * Returns if it's settled. The sync then has to compare again: the numbers can
 * be other ones now, and from here on it notices when a check changes them.
 */
export async function settleRaised(
  db: Database,
  accountId: string,
  synced: Record<string, number>,
): Promise<boolean> {
  // All zeros is a game that is still loading: the next sync can tell.
  if (!Object.values(synced).some((xp) => xp > 0)) return false;

  return db.transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const check = await tx.query.hiscoreChecks.findFirst({
      where: eq(hiscoreChecks.accountId, accountId),
      columns: { raisedFrom: true, activityIds: true },
    });
    // Another sync was just before this one.
    if (!check?.raisedFrom) return true;
    const { raisedFrom, activityIds } = check;
    await tx
      .update(hiscoreChecks)
      .set({ raisedFrom: null, activityIds: [] })
      .where(eq(hiscoreChecks.accountId, accountId));

    // Also when it's zero: that is a skill they never trained.
    const isLower = (await getSkills(tx, accountId)).some(
      ({ name, xp }) => synced[name] !== undefined && synced[name] < xp,
    );
    if (!isLower) return true;
    console.log({ event: "hiscores_were_someone_else", account_id: accountId });

    if (activityIds.length > 0)
      await tx.delete(activities).where(inArray(activities.id, activityIds));

    const last = await getHistoryUntil(tx, accountId, raisedFrom);
    // Nothing to go back to, so leave it to a force resync.
    if (!last) {
      await tx
        .update(accounts)
        .set({ forceResync: true, updatedAt: sql`${accounts.updatedAt}` })
        .where(eq(accounts.id, accountId));
      return true;
    }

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
      .set({ days: last.days, metrics: last.metrics, totals: last.totals })
      .where(
        and(
          eq(playerHistory.accountId, accountId),
          eq(playerHistory.month, last.month),
        ),
      );

    await tx.delete(playerSkills).where(eq(playerSkills.accountId, accountId));
    await savePlayerSkills(tx, accountId, getSkillsOf(last));
    const records = await tx.query.bossRecords.findFirst({
      where: eq(bossRecords.accountId, accountId),
      columns: { killCounts: true },
    });
    if (records) {
      const killCounts = Object.fromEntries(
        [...getKnownTotals(last)].flatMap(([metric, total]) =>
          isBossMetric(metric) ? [[METRIC_NAMES.get(metric)!, total]] : [],
        ),
      );
      // Their plugin can have told us about more since.
      const reported = getBossKillCounts(records.killCounts);
      for (const [boss, kc] of Object.entries(reported))
        killCounts[boss] = Math.max(killCounts[boss] ?? 0, kc);
      await tx
        .update(bossRecords)
        .set({
          highestKillCounts: killCounts,
          updatedAt: sql`${bossRecords.updatedAt}`,
        })
        .where(eq(bossRecords.accountId, accountId));
    }
    return true;
  });
}
