import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { Database, bossRecords } from "@runeprofile/db";
import {
  BossKillCounts,
  CLIENT_KILL_COUNT_KEYS,
  COLLECTION_LOG_TABS,
  CollectionLogPage,
  KcMilestoneEvent,
  getBossKillCounts,
  getKcMilestonePassed,
} from "@runeprofile/runescape";

import { addActivities } from "~/lib/activity-log/add-activities";

// Chat Commands keys are lowercase boss names ("theatre of blood hard mode").
// Bounded so a client can't grow the row without limit.
const bossKeySchema = z.string().min(1).max(100);
const MAX_RECORDS = 1000;

/**
 * A record of boss name -> value that drops entries it can't accept instead
 * of failing. Chat Commands' config also holds junk keys parsed from chat
 * (e.g. "wintrade" with a huge "time"); rejecting them would fail the whole
 * profile sync these records ride along with. Anything that isn't an object
 * is ignored the same way.
 */
const lenientRecord = (valueSchema: z.ZodType<number>) =>
  z.unknown().transform((input): Record<string, number> | undefined => {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      return undefined;
    }
    const kept: Record<string, number> = {};
    let count = 0;
    for (const [key, value] of Object.entries(input)) {
      if (count >= MAX_RECORDS) break;
      if (!bossKeySchema.safeParse(key).success) continue;
      const parsed = valueSchema.safeParse(value);
      if (!parsed.success) continue;
      kept[key] = parsed.data;
      count++;
    }
    return kept;
  });

export const bossRecordsInputSchema = {
  killCounts: lenientRecord(z.number().int().min(0).max(2_147_483_647)),
  // Seconds.
  personalBests: lenientRecord(
    z
      .number()
      .positive()
      .max(86_400 * 7),
  ),
};

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type BossRecordsInput = {
  killCounts?: Record<string, number>;
  personalBests?: Record<string, number>;
};

export type BossRecords = {
  killCounts: Record<string, number>;
  personalBests: Record<string, number>;
};

// More at once is a player catching up (counts from another computer, say),
// not someone passing them just now.
const MAX_MILESTONES_AT_ONCE = 5;

/**
 * Whether Chat Commands reports kill counts. The few the plugin reads from the
 * client itself say nothing about the other bosses, so they don't count.
 */
export const hasChatCommandsKillCounts = (
  killCounts: Record<string, number> = {},
) =>
  Object.keys(
    getBossKillCounts(
      Object.fromEntries(
        Object.entries(killCounts).filter(
          ([key]) => !CLIENT_KILL_COUNT_KEYS.has(key),
        ),
      ),
    ),
  ).length > 0;

/**
 * Raises the highest known counts to the reported ones, and gives an event
 * for every boss that passed a milestone on the way.
 *
 * The first count seen for a boss is only a starting point: there is no
 * telling when its milestones were passed. The exception is a count of 1
 * with `isFirstKill`, which can only be the first kill itself.
 */
function raiseHighestKillCounts(
  previous: BossKillCounts,
  reported: BossKillCounts,
  isFirstKill: boolean,
): { highest: BossKillCounts; events: KcMilestoneEvent[] } {
  const highest = { ...previous };
  const events: KcMilestoneEvent[] = [];

  for (const [boss, newKc] of Object.entries(reported)) {
    const oldKc = previous[boss] ?? (isFirstKill && newKc === 1 ? 0 : newKc);
    highest[boss] = Math.max(previous[boss] ?? 0, newKc);

    const kc = getKcMilestonePassed(boss, oldKc, newKc);
    if (kc !== undefined) {
      events.push({ type: "kc_milestone", data: { boss, kc } });
    }
  }

  return {
    highest,
    events: events.length > MAX_MILESTONES_AT_ONCE ? [] : events,
  };
}

const isSubset = (
  part: Record<string, number>,
  whole: Record<string, number>,
) => Object.entries(part).every(([key, value]) => whole[key] === value);

/**
 * Merges the reported values into the account's stored records and logs the
 * KC milestones they passed. Keys are never removed: Chat Commands only adds
 * or overwrites them, and a client that reports nothing (plugin disabled,
 * fresh install) must not wipe them.
 *
 * Skips the write when nothing changed, so routine syncs don't churn the row.
 * The account must exist (the row references it).
 */
export async function recordBossRecords(
  db: Database,
  accountId: string,
  input: BossRecordsInput,
  options: { forceResync: boolean } = { forceResync: false },
): Promise<KcMilestoneEvent[]> {
  const killCounts = input.killCounts ?? {};
  const personalBests = input.personalBests ?? {};
  if (
    Object.keys(killCounts).length === 0 &&
    Object.keys(personalBests).length === 0
  ) {
    return [];
  }

  const stored = await getBossRecords(db, accountId);
  if (
    stored &&
    isSubset(killCounts, stored.killCounts) &&
    isSubset(personalBests, stored.personalBests) &&
    !options.forceResync
  ) {
    return [];
  }

  return db.transaction(async (tx) => {
    const row = await lockBossRecords(tx, accountId);
    const known = getBossKillCounts(row.killCounts);
    const previous = row.highestKillCounts ?? known;
    const reported = getBossKillCounts(killCounts);
    // Lower than last time: another computer, where a 1 may be years old.
    const isBehind = Object.entries(reported).some(
      ([boss, kc]) => kc < (known[boss] ?? 0),
    );
    const { highest, events } = raiseHighestKillCounts(
      previous,
      reported,
      hasChatCommandsKillCounts(row.killCounts) && !isBehind,
    );

    await tx
      .update(bossRecords)
      .set({
        killCounts: sql`${bossRecords.killCounts} || ${JSON.stringify(killCounts)}::jsonb`,
        personalBests: sql`${bossRecords.personalBests} || ${JSON.stringify(personalBests)}::jsonb`,
        // A force resync also corrects counts that were wrongly too high.
        highestKillCounts: options.forceResync
          ? { ...previous, ...reported }
          : highest,
        updatedAt: sql`now()`,
      })
      .where(eq(bossRecords.accountId, accountId));

    if (options.forceResync || events.length === 0) return [];
    await addActivities(tx, { accountId, activities: events });
    return events;
  });
}

/**
 * Raises the highest known counts to those on the hiscores, and logs the KC
 * milestones that passed.
 */
export async function recordHiscoreKillCounts(
  db: Pick<Database, "transaction">,
  accountId: string,
  reported: BossKillCounts,
  options: { logMilestones: boolean } = { logMilestones: true },
): Promise<{
  hasRaised: boolean;
  /** Without the bosses we knew no count of. */
  hasGained: boolean;
  events: KcMilestoneEvent[];
}> {
  return db.transaction(async (tx) => {
    const row = await lockBossRecords(tx, accountId);
    const previous = row.highestKillCounts ?? getBossKillCounts(row.killCounts);
    // The hiscores hide low counts, so a boss showing up is no first kill.
    const { highest, events } = raiseHighestKillCounts(
      previous,
      reported,
      false,
    );
    if (isSubset(highest, previous))
      return { hasRaised: false, hasGained: false, events: [] };
    const hasGained = Object.entries(previous).some(
      ([boss, kc]) => highest[boss]! > kc,
    );

    await tx
      .update(bossRecords)
      .set({ highestKillCounts: highest })
      .where(eq(bossRecords.accountId, accountId));

    if (!options.logMilestones)
      return { hasRaised: true, hasGained, events: [] };
    if (events.length > 0) {
      await addActivities(tx, { accountId, activities: events });
    }
    return { hasRaised: true, hasGained, events };
  });
}

/** Locked, so two syncs at once cannot both log the same milestone. */
async function lockBossRecords(tx: Transaction, accountId: string) {
  const lock = () =>
    tx
      .select({
        killCounts: bossRecords.killCounts,
        highestKillCounts: bossRecords.highestKillCounts,
      })
      .from(bossRecords)
      .where(eq(bossRecords.accountId, accountId))
      .for("update");
  const [row] = await lock();
  if (row) return row;

  // There is nothing to lock yet, so make it.
  await tx
    .insert(bossRecords)
    .values({ accountId, killCounts: {}, personalBests: {} })
    .onConflictDoNothing();
  return (await lock())[0]!;
}

export async function getBossRecords(
  db: Database,
  accountId: string,
): Promise<BossRecords | null> {
  const row = await db.query.bossRecords.findFirst({
    where: eq(bossRecords.accountId, accountId),
    columns: { killCounts: true, personalBests: true },
  });
  return row ?? null;
}

export type ResolvedCounter = {
  label: string;
  shortLabel?: string;
  type: "kc" | "pb";
  // Kill count, or personal best in seconds. Null when unknown.
  value: number | null;
};

/**
 * Resolves a page's kill count / personal best lines from what the plugin
 * uploaded. Lines it has no value for stay null.
 */
export function resolvePageCounters(
  page: Pick<CollectionLogPage, "counters">,
  records: BossRecords | null,
): ResolvedCounter[] {
  return (page.counters ?? []).map((counter) => {
    const stored =
      counter.type === "kc" ? records?.killCounts : records?.personalBests;
    const key = counter.keys?.find((k) => stored?.[k] !== undefined);
    const value = key !== undefined ? stored![key]! : null;

    return {
      label: counter.label,
      ...(counter.shortLabel && { shortLabel: counter.shortLabel }),
      type: counter.type,
      value,
    };
  });
}

const PAGES: CollectionLogPage[] = COLLECTION_LOG_TABS.flatMap(
  (tab) => tab.pages,
);

export type PageKillCount = {
  page: string;
  label: string;
  count: number;
};

/**
 * The kill counts collection log pages have a line for but the hiscores don't,
 * such as Hunter rumours. The website reads the others from the hiscores.
 * Only known names are returned, for the same reason as personal bests below.
 */
export function resolveNonHiscoreKillCounts(
  records: Pick<BossRecords, "killCounts"> | null,
): PageKillCount[] {
  if (!records) return [];
  return PAGES.flatMap((page) => {
    const counters = (page.counters ?? []).filter(
      (counter) => counter.type === "kc" && !counter.hiscore,
    );
    return resolvePageCounters(
      { counters },
      { killCounts: records.killCounts, personalBests: {} },
    ).flatMap(({ label, value }) =>
      value === null ? [] : [{ page: page.name, label, count: value }],
    );
  });
}

export type PagePersonalBest = {
  page: string;
  label: string;
  seconds: number;
  // Not on the in-game page.
  extra: boolean;
};

/**
 * The personal bests collection log pages have a line for. Everything else
 * stays private: Chat Commands stores whatever name a chat message claims, so
 * the raw records hold arbitrary (often offensive) text.
 */
export function resolvePersonalBests(
  records: Pick<BossRecords, "personalBests"> | null,
): PagePersonalBest[] {
  if (!records) return [];
  const { personalBests } = records;
  return PAGES.flatMap((page) => {
    const tableKeys = new Set(
      page.personalBestTable?.columns.map((c) => c.key),
    );
    return (page.counters ?? []).flatMap((counter) => {
      if (counter.type !== "pb") return [];
      const extra = !!counter.extra;
      // The page's table already has a row for it.
      if (extra && counter.keys?.some((key) => tableKeys.has(key))) return [];
      const [resolved] = resolvePageCounters(
        { counters: [counter] },
        { killCounts: {}, personalBests },
      );
      // Chat Commands' overall time can lag behind its per-size times, so a
      // line that also has a table column takes the fastest of them all.
      const times = [
        resolved?.value,
        ...(page.personalBestTable?.columns ?? [])
          .filter(({ key }) => counter.keys?.includes(key))
          .flatMap(({ key }) =>
            page.personalBestTable!.rows.map(
              ({ suffix }) => personalBests[key + suffix],
            ),
          ),
      ].filter((time) => time != null);
      return times.length === 0
        ? []
        : [
            {
              page: page.name,
              label: counter.label,
              seconds: Math.min(...times),
              extra,
            },
          ];
    });
  });
}

export type PagePersonalBestTable = {
  page: string;
  // Empty label: the table needs no header.
  columns: string[];
  rows: { label: string; seconds: (number | null)[] }[];
};

/** Pages' personal best breakdowns, without the rows and columns that have no times. */
export function resolvePersonalBestTables(
  records: Pick<BossRecords, "personalBests"> | null,
): PagePersonalBestTable[] {
  if (!records) return [];
  return PAGES.flatMap((page) => {
    const table = page.personalBestTable;
    if (!table) return [];

    const columns = table.columns.flatMap(({ label, key }) => {
      const times = table.rows.map(
        (row) => records.personalBests[key + row.suffix] ?? null,
      );
      const known = times.filter((time) => time !== null);
      if (known.length === 0) return [];
      const fastest = Math.min(...known);
      return [
        {
          label: label ?? "",
          times: times.map((time, i) =>
            table.rows[i]!.fastest ? fastest : time,
          ),
        },
      ];
    });
    if (columns.length === 0) return [];

    return [
      {
        page: page.name,
        columns: columns.map((column) => column.label),
        rows: table.rows
          .map((row, i) => ({
            label: row.label,
            seconds: columns.map((column) => column.times[i]!),
          }))
          .filter((row) => row.seconds.some((time) => time !== null)),
      },
    ];
  });
}
