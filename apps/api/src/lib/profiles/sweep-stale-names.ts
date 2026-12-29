import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { Database, accounts, lower } from "@runeprofile/db";
import { STALE_HOLDER_DAYS } from "@runeprofile/runescape";

import { settleNameClaim } from "~/lib/profiles/resolve-username";

// Each grant is a transaction plus R2 moves and KV deletes; keep one run well
// inside Worker limits. Anything left over is picked up by the next run.
const SWEEP_BATCH_SIZE = 50;

export type SweepResult = {
  granted: { accountId: string; from: string; to: string }[];
  skipped: number;
  failed: number;
};

/**
 * Settles pending usernames whose holder is gone, or has gone stale since the
 * claim was parked. The sync path already evicts a stale holder at claim time;
 * this catches claims that were parked while the holder was still within the
 * window and whose claimant has not synced since.
 *
 * Each claim is replayed through `resolveUsername` exactly as if the claimant
 * had synced its pending name, so the sweep cannot do anything a sync could
 * not. A claim is only replayed when it is newer than the holder's last sync —
 * the claim must be the more recent sighting of the name.
 */
export async function sweepStalePendingNames(
  db: Database,
  bucket: R2Bucket,
  kv: KVNamespace,
): Promise<SweepResult> {
  const holder = alias(accounts, "holder");
  const claims = await db
    .select({
      id: accounts.id,
      username: accounts.username,
      pendingUsername: accounts.pendingUsername,
    })
    .from(accounts)
    .leftJoin(
      holder,
      and(
        eq(lower(holder.username), lower(accounts.pendingUsername)),
        ne(holder.id, accounts.id),
      ),
    )
    .where(
      and(
        isNotNull(accounts.pendingUsername),
        or(
          isNull(holder.id),
          and(
            sql`${holder.updatedAt} < now() - ${sql.raw(`interval '${STALE_HOLDER_DAYS} days'`)}`,
            gt(accounts.updatedAt, holder.updatedAt),
          ),
        ),
      ),
    )
    .orderBy(asc(holder.updatedAt), desc(accounts.updatedAt))
    .limit(SWEEP_BATCH_SIZE);

  const result: SweepResult = { granted: [], skipped: 0, failed: 0 };

  for (const claim of claims) {
    const wanted = claim.pendingUsername!;
    try {
      const granted = await settleNameClaim(db, bucket, kv, {
        id: claim.id,
        username: claim.username,
        pendingUsername: wanted,
      });
      if (!granted) {
        // Holder came back to life (or a chain we cannot settle); leave it.
        result.skipped++;
        continue;
      }

      result.granted.push({
        accountId: claim.id,
        from: claim.username,
        to: wanted,
      });
    } catch (error) {
      result.failed++;
      console.error(`Stale-name sweep failed for ${claim.id}:`, error);
    }
  }

  console.log({
    event: "stale-pending-names-swept",
    candidates: claims.length,
    granted: result.granted.length,
    skipped: result.skipped,
    failed: result.failed,
  });

  return result;
}
