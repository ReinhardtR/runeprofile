import { and, desc, eq, sql } from "drizzle-orm";

import { Database, accounts, playerHistory } from "@runeprofile/db";
import {
  MetricTotals,
  getBossKillCounts,
  getMetricTotals,
} from "@runeprofile/runescape";

import { listSkills } from "~/lib/profiles/player-skills";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export const getToday = () => new Date().toISOString().slice(0, 10);

/** The day a player's stored XP and kill counts are from. */
export const getTotalsDay = (account: {
  totalsDay: string | null;
  updatedAt: string;
}) => account.totalsDay ?? account.updatedAt.slice(0, 10);

/** What `getStoredTotals` needs, for relational queries. */
export const storedTotalsQuery = {
  columns: { totalsDay: true, updatedAt: true },
  with: {
    playerSkills: { columns: { xp: true } },
    bossRecords: { columns: { killCounts: true, highestKillCounts: true } },
  },
} as const;

/** The XP and kill counts a player has now, and the day those are from. */
export function getStoredTotals({
  playerSkills,
  bossRecords,
  ...account
}: {
  totalsDay: string | null;
  updatedAt: string;
  playerSkills: { xp: number[] } | null;
  bossRecords: {
    killCounts: Record<string, number>;
    highestKillCounts: Record<string, number> | null;
  } | null;
}) {
  return {
    day: getTotalsDay(account),
    totals: getMetricTotals({
      skills: listSkills(playerSkills),
      killCounts:
        bossRecords?.highestKillCounts ??
        getBossKillCounts(bossRecords?.killCounts ?? {}),
    }),
  };
}

/**
 * Puts what a player had at the end of their last day into their history. Call
 * it before storing new XP or kill counts; only the first time each day does
 * something.
 *
 * Never fails: missing a day in the history is better than losing a sync.
 */
export async function finishLastDay(
  db: Database,
  accountId: string,
  /** As far as the caller knows. Null for a new profile. */
  totalsDay: string | null,
  today: string,
) {
  if (totalsDay === null || totalsDay >= today) return;
  try {
    await db.transaction((tx) => closeLastDay(tx, accountId, today));
  } catch (error) {
    console.error("Failed to record history:", error);
  }
}

/**
 * The same, for in a transaction with the new numbers. The player stays locked
 * until it ends, so no sync comes in between.
 */
export async function closeLastDay(
  tx: Transaction,
  accountId: string,
  today: string,
) {
  await lockAccount(tx, accountId);
  // With the day again: a sync could just have stored today's numbers.
  const account = await tx.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    ...storedTotalsQuery,
  });
  if (!account) return;
  const { day, totals } = getStoredTotals(account);
  if (day >= today) return;

  await recordHistory(tx, accountId, { day, totals });
  await tx
    .update(accounts)
    // This is no sync, so it must not look like one.
    .set({ totalsDay: today, updatedAt: sql`${accounts.updatedAt}` })
    .where(eq(accounts.id, accountId));
}

/** Syncs change this row first, so they wait, or this waits for them. */
export const lockAccount = (tx: Transaction, accountId: string) =>
  tx
    .select({
      username: accounts.username,
      pendingUsername: accounts.pendingUsername,
      updatedAt: accounts.updatedAt,
    })
    .from(accounts)
    .where(eq(accounts.id, accountId))
    // The same lock as a change, which doesn't stop new activities.
    .for("no key update");

type Changes = Pick<
  typeof playerHistory.$inferSelect,
  "days" | "metrics" | "totals"
>;

/** What was known at the end of a month: the last total of each metric. */
export const getKnownTotals = ({ metrics, totals }: Changes): MetricTotals =>
  new Map(metrics.map((metric, i) => [metric, totals[i]!]));

const append = (changes: Changes, day: number, totals: MetricTotals) => ({
  days: [...changes.days, ...Array<number>(totals.size).fill(day)],
  metrics: [...changes.metrics, ...totals.keys()],
  totals: [...changes.totals, ...totals.values()],
});

const NOTHING: Changes = { days: [], metrics: [], totals: [] };

/**
 * Adds what changed on a day that is over. A day that is already in there, or
 * is before the last one, changes nothing. So never add numbers from elsewhere
 * directly: that would lose the day `finishLastDay` still has to add.
 */
export async function recordHistory(
  tx: Pick<Database, "select" | "insert" | "update">,
  accountId: string,
  { day, totals }: { day: string; totals: MetricTotals },
) {
  const month = `${day.slice(0, 7)}-01`;
  const dayOfMonth = Number(day.slice(8));

  // Locked, so a second sync waits, and then sees that the day is in there.
  const [last] = await tx
    .select()
    .from(playerHistory)
    .where(eq(playerHistory.accountId, accountId))
    .orderBy(desc(playerHistory.month))
    .limit(1)
    .for("update");
  if (last && last.month > month) return;
  const isSameMonth = last?.month === month;
  if (isSameMonth && last.days.at(-1)! >= dayOfMonth) return;

  const known: MetricTotals = last ? getKnownTotals(last) : new Map();
  const changed: MetricTotals = new Map(
    [...totals].filter(([metric, total]) => known.get(metric) !== total),
  );
  if (changed.size === 0) return;

  if (isSameMonth) {
    await tx
      .update(playerHistory)
      .set(append(last, dayOfMonth, changed))
      .where(
        and(
          eq(playerHistory.accountId, accountId),
          eq(playerHistory.month, month),
        ),
      );
  } else {
    await tx
      .insert(playerHistory)
      .values({
        accountId,
        month,
        ...append(append(NOTHING, 0, known), dayOfMonth, changed),
      })
      .onConflictDoNothing();
  }
}
