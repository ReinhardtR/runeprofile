import { and, eq, gt, isNull, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  bossRecords,
  hiscoreChecks,
  playerHistory,
  playerSkills,
} from "@runeprofile/db";
import {
  ActivityEvent,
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
} from "~/lib/history/player-history";
import { deleteDiffProfileCache } from "~/lib/profiles/diff-cache";
import type { ProfileUpdates } from "~/lib/profiles/get-profile-updates";
import { listSkills, savePlayerSkills } from "~/lib/profiles/player-skills";

const DAY_MS = 86_400_000;

// Older progress still counts, but it's no news: see `raiseToHiscores`.
const MAX_NEWS_AGE_DAYS = 7;

type Theirs = Extract<Judgement, { result: "theirs" }>;

/**
 * Stores what the hiscores know and we didn't. Only call it with numbers that
 * are theirs: see `judgeHiscores`. Gives the activities to post, which there
 * are none of when our last numbers are too old for it to be news.
 */
export async function raiseToHiscores(
  db: Database,
  kv: KVNamespace,
  player: { id: string; totalsDay: string },
  { skills, newSkills, killCounts }: Theirs,
): Promise<{ hasGained: boolean; activities: ActivityEvent[] }> {
  const today = getToday();
  const isNews =
    Date.parse(today) - Date.parse(player.totalsDay) <=
    MAX_NEWS_AGE_DAYS * DAY_MS;

  await closeLastDay(db, player.id, today);

  const raised = await raiseSkills(db, player, [...skills, ...newSkills]);
  // A skill that is new to us can have been trained years ago.
  const news = isNews
    ? raised.updates.filter(
        ({ name }) => !newSkills.some((skill) => skill.name === name),
      )
    : [];
  const maxed = isNews ? checkMaxedEvent(raised.before, news) : undefined;
  const activities: ActivityEvent[] = [
    ...checkLevelUpEvents(news),
    ...checkXpMilestoneEvents(news),
    ...(maxed ? [maxed] : []),
  ];
  if (activities.length > 0)
    await addActivities(db, { accountId: player.id, activities });

  const kills = await recordHiscoreKillCounts(db, player.id, killCounts, {
    logMilestones: isNews,
  });
  if (kills.hasRaised) await markRaised(db, player);
  // The next sync has to compare with the new numbers.
  if (raised.updates.length > 0) await deleteDiffProfileCache(kv, player.id);

  return {
    hasGained: raised.updates.length > 0 || kills.hasRaised,
    activities: [...activities, ...kills.events],
  };
}

async function raiseSkills(
  db: Database,
  player: { id: string; totalsDay: string },
  wanted: ProfileUpdates["skills"],
) {
  if (wanted.length === 0) return { before: [], updates: [] };
  return db.transaction(async (tx) => {
    // Syncs change this row first, so they wait, or this waits for them.
    await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.id, player.id))
      .for("update");
    const before = listSkills(
      await tx.query.playerSkills.findFirst({
        where: eq(playerSkills.accountId, player.id),
        columns: { xp: true },
      }),
    );
    const updates = wanted.flatMap(({ name, xp }) => {
      const oldXp = before.find((skill) => skill.name === name)?.xp ?? 0;
      return xp > oldXp ? [{ name, xp, oldXp }] : [];
    });
    await savePlayerSkills(tx, player.id, updates);
    if (updates.length > 0) await markRaised(tx, player);
    return { before, updates };
  });
}

/** Remembers which numbers were still from the plugin, for `settleRaised`. */
const markRaised = (
  db: Pick<Database, "insert">,
  player: { id: string; totalsDay: string },
) =>
  db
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
 * the last sync goes. Returns if it did.
 */
export async function settleRaised(
  db: Database,
  kv: KVNamespace,
  accountId: string,
  raisedFrom: string,
  synced: Record<string, number>,
): Promise<boolean> {
  const wasSomeoneElse = await db.transaction(async (tx) => {
    await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .for("update");
    const stored = listSkills(
      await tx.query.playerSkills.findFirst({
        where: eq(playerSkills.accountId, accountId),
        columns: { xp: true },
      }),
    );
    await tx
      .update(hiscoreChecks)
      .set({ raisedFrom: null })
      .where(eq(hiscoreChecks.accountId, accountId));
    const isLower = stored.some(({ name, xp }) => {
      const real = synced[name];
      return real !== undefined && real > 0 && real < xp;
    });
    if (!isLower) return false;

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
  if (wasSomeoneElse) {
    console.log({ event: "hiscores_were_someone_else", account_id: accountId });
    await deleteDiffProfileCache(kv, accountId);
  }
  return wasSomeoneElse;
}
