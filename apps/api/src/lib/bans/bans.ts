import { eq, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  bans,
  profileTokens,
  refusedProfiles,
} from "@runeprofile/db";
import {
  BanReason,
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape";

import {
  RuneProfileAccountNotFoundError,
  RuneProfileBannedError,
} from "~/lib/errors";
import { renamePlayerModels } from "~/lib/models/manage-models";
import { deleteProfile } from "~/lib/profiles/delete-profile";
import { deleteDiffProfileCache } from "~/lib/profiles/diff-cache";
import { cascadeFreedName } from "~/lib/profiles/resolve-username";

/** For queries on `accounts` that a banned player's data must stay out of. */
export const isNotBanned = sql`not exists (select 1 from ${bans} where ${bans.accountId} = ${accounts.id})`;

export async function assertNotBanned(
  db: Pick<Database, "select">,
  accountId: string,
) {
  const rows = await db
    .select({ accountId: bans.accountId })
    .from(bans)
    .where(eq(bans.accountId, accountId));
  if (rows.length > 0) throw RuneProfileBannedError;
}

/**
 * Refuses an account from now on and takes its profile off the site.
 *
 * A profile that is kept is hidden the way an abandoned one is: it loses its
 * name, clan and group, which is how everything finds it. The first sync after
 * the ban is lifted reports all of those again.
 */
export async function banAccount(
  env: Pick<Env, "BUCKET" | "KV">,
  db: Database,
  ban: {
    accountId: string;
    reason: BanReason;
    note?: string | null;
    isAutomatic?: boolean;
    deletesProfile: boolean;
    /** For accounts without a profile. */
    username?: string;
  },
) {
  const { accountId, reason, note = null, isAutomatic = false } = ban;
  const hiddenUsername = placeholderUsername();

  const { username, hadProfile } = await db.transaction(async (tx) => {
    // Waits for a running sync, which would bring the name back otherwise. A
    // sync that starts later sees the ban.
    const [account] = await tx
      .select({ username: accounts.username })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .for("update");
    const username = account?.username ?? ban.username;
    if (!username) throw RuneProfileAccountNotFoundError;

    await tx
      .insert(bans)
      .values({ accountId, username, reason, note, isAutomatic })
      .onConflictDoUpdate({
        target: bans.accountId,
        set: {
          reason,
          note,
          isAutomatic,
          // Not the name we gave it at the first ban.
          ...(!isPlaceholderUsername(username) && { username }),
        },
      });
    await tx
      .delete(refusedProfiles)
      .where(eq(refusedProfiles.accountId, accountId));
    if (account) {
      await tx
        .update(accounts)
        .set({
          username: hiddenUsername,
          pendingUsername: null,
          clanName: null,
          clanRank: null,
          clanIcon: null,
          clanTitle: null,
          groupName: null,
          // Not a sync.
          updatedAt: sql`${accounts.updatedAt}`,
        })
        .where(eq(accounts.id, accountId));
      await tx
        .delete(profileTokens)
        .where(eq(profileTokens.accountId, accountId));
    }
    return { username, hadProfile: !!account };
  });

  if (hadProfile) {
    await Promise.all([
      deleteDiffProfileCache(env.KV, accountId),
      renamePlayerModels(env.BUCKET, username, hiddenUsername),
    ]);
    if (ban.deletesProfile) await deleteProfile(db, env.BUCKET, accountId);
    if (!isPlaceholderUsername(username)) {
      await cascadeFreedName(db, env.BUCKET, env.KV, username);
    }
  }

  console.log({
    event: "account_banned",
    account_id: accountId,
    reason,
    automatic: isAutomatic,
    profile_deleted: hadProfile && ban.deletesProfile,
  });
  return { username };
}
