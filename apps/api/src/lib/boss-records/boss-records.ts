import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { Database, bossRecords } from "@runeprofile/db";
import { COLLECTION_LOG_TABS, CollectionLogPage } from "@runeprofile/runescape";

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

export type BossRecordsInput = {
  killCounts?: Record<string, number>;
  personalBests?: Record<string, number>;
};

export type BossRecords = {
  killCounts: Record<string, number>;
  personalBests: Record<string, number>;
};

/**
 * Merges the reported values into the account's stored records. Keys are
 * never removed: Chat Commands only adds or overwrites them, and a client
 * that reports nothing (plugin disabled, fresh install) must not wipe them.
 *
 * Skips the write when nothing changed, so routine syncs don't churn the row.
 * The account must exist (the row references it).
 */
export async function upsertBossRecords(
  db: Database,
  accountId: string,
  input: BossRecordsInput,
): Promise<void> {
  const killCounts = input.killCounts ?? {};
  const personalBests = input.personalBests ?? {};
  if (
    Object.keys(killCounts).length === 0 &&
    Object.keys(personalBests).length === 0
  ) {
    return;
  }

  await db
    .insert(bossRecords)
    .values({ accountId, killCounts, personalBests })
    .onConflictDoUpdate({
      target: bossRecords.accountId,
      set: {
        killCounts: sql`${bossRecords.killCounts} || excluded.kill_counts`,
        personalBests: sql`${bossRecords.personalBests} || excluded.personal_bests`,
        updatedAt: sql`now()`,
      },
      setWhere: sql`not (
        ${bossRecords.killCounts} @> excluded.kill_counts
        and ${bossRecords.personalBests} @> excluded.personal_bests
      )`,
    });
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
  return COLLECTION_LOG_TABS.flatMap((tab) => tab.pages).flatMap((page) =>
    resolvePageCounters(page, {
      killCounts: {},
      personalBests: records.personalBests,
    }).flatMap(({ type, label, value }, i) =>
      type === "pb" && value !== null
        ? [
            {
              page: page.name,
              label,
              seconds: value,
              extra: !!page.counters?.[i]?.extra,
            },
          ]
        : [],
    ),
  );
}
