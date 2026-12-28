import { sql } from "drizzle-orm";

import { Database, playerSkills } from "@runeprofile/db";
import { SKILL_METRICS } from "@runeprofile/runescape";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

const UNKNOWN = -1;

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
