import { SQL, eq, sql } from "drizzle-orm";

import { Database, playerDiaries } from "@runeprofile/db";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type DiaryTier = { areaId: number; tier: number; completedCount: number };

/** The diary tiers a player has a count for, by area and tier. */
export function listDiaryTiers(
  row: { tiers: number[]; counts: number[] } | null | undefined,
): DiaryTier[] {
  return (row?.tiers ?? [])
    .map((tier, i) => ({
      areaId: Math.floor(tier / 10),
      tier: tier % 10,
      completedCount: row!.counts[i]!,
    }))
    .sort((a, b) => a.areaId - b.areaId || a.tier - b.tier);
}

export async function getPlayerDiaries(db: Database, accountId: string) {
  return listDiaryTiers(
    await db.query.playerDiaries.findFirst({
      where: eq(playerDiaries.accountId, accountId),
      columns: { tiers: true, counts: true },
    }),
  );
}

/**
 * Saves the diary tiers whose count changed, and leaves the player's other tiers
 * as they are. Merged by the database, so syncs at the same time keep each
 * other's tiers.
 */
export async function savePlayerDiaries(
  tx: Transaction,
  accountId: string,
  changed: DiaryTier[],
) {
  if (changed.length === 0) return;

  const tiers = changed.map(({ areaId, tier }) => areaId * 10 + tier);
  const counts = changed.map(({ completedCount }) => completedCount);

  const changedTiers = `{${tiers.join(",")}}`;
  const merge = (column: SQL, added: SQL) =>
    sql`array(select ${column} from unnest(${playerDiaries.tiers}, ${playerDiaries.counts}) with ordinality as stored(tier, count, i) where tier <> all(${changedTiers}::int[]) order by i) || ${added}`;

  await tx
    .insert(playerDiaries)
    .values({ accountId, tiers, counts })
    .onConflictDoUpdate({
      target: playerDiaries.accountId,
      set: {
        tiers: merge(sql`tier`, sql`excluded.tiers`),
        counts: merge(sql`count`, sql`excluded.counts`),
      },
    });
}
