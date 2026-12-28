import { eq, sql } from "drizzle-orm";

import { Database, playerSkills } from "@runeprofile/db";
import { SKILL_METRICS } from "@runeprofile/runescape";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const UNKNOWN = -1;

/** The skills a player has XP for, as far as we know. */
export function listSkills(
  row: { xp: number[] } | null | undefined,
): { name: string; xp: number }[] {
  return Object.entries(SKILL_METRICS)
    .map(([name, number]) => ({ name, xp: row?.xp[number - 1] ?? UNKNOWN }))
    .filter((skill) => skill.xp !== UNKNOWN);
}

export async function getPlayerSkills(db: Database, accountId: string) {
  return listSkills(
    await db.query.playerSkills.findFirst({
      where: eq(playerSkills.accountId, accountId),
      columns: { xp: true },
    }),
  );
}

/**
 * Saves the skills whose XP changed, and leaves the player's other skills as
 * they are. Merged by the database, so syncs at the same time keep each other's
 * skills.
 */
export async function savePlayerSkills(
  tx: Transaction,
  accountId: string,
  changed: { name: string; xp: number }[],
) {
  if (changed.length === 0) return;

  const places = changed.map((skill) => SKILL_METRICS[skill.name]! - 1);
  const xp = Array<number>(Math.max(...places) + 1).fill(UNKNOWN);
  changed.forEach((skill, i) => (xp[places[i]!] = skill.xp));

  await tx
    .insert(playerSkills)
    .values({ accountId, xp })
    .onConflictDoUpdate({
      target: playerSkills.accountId,
      // The lists can differ in length: the shorter one gives null, not -1.
      set: {
        xp: sql`array(
          select coalesce(nullif(synced, -1), stored, -1)
          from unnest(excluded.xp, ${playerSkills.xp}) with ordinality as skill(synced, stored, place)
          order by place
        )`,
      },
    });
}
