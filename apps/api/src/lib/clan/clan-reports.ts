import { eq, sql } from "drizzle-orm";

import { Database, clanReports } from "@runeprofile/db";

/**
 * Remembers what a player's game says about their clan. We use it to see who
 * owns a clan and when one was renamed. Forgotten once the player has no clan
 * or stops sharing it. Older plugins report neither detail. Returns if there was
 * something to write.
 */
export async function recordClanReport(
  db: Database,
  accountId: string,
  clan: { name: string; joinedOn?: string; owner?: string },
) {
  if (!clan.name) {
    await db.delete(clanReports).where(eq(clanReports.accountId, accountId));
    return false;
  }
  if (!clan.joinedOn && !clan.owner) return false;

  // A detail missing from this report doesn't undo what we knew.
  const joinedOn = sql`coalesce(excluded.joined_on, ${clanReports.joinedOn})`;
  const ownerName = sql`coalesce(excluded.owner_name, ${clanReports.ownerName})`;
  const written = await db
    .insert(clanReports)
    .values({
      accountId,
      clanName: clan.name,
      joinedOn: clan.joinedOn,
      ownerName: clan.owner,
    })
    .onConflictDoUpdate({
      target: [clanReports.accountId, clanReports.clanName],
      set: { joinedOn, ownerName, reportedAt: sql`excluded.reported_at` },
      setWhere: sql`${clanReports.joinedOn} is distinct from ${joinedOn}
        or ${clanReports.ownerName} is distinct from ${ownerName}
        or ${clanReports.reportedAt} < now() - interval '1 day'`,
    })
    .returning({ clanName: clanReports.clanName });
  return written.length > 0;
}
