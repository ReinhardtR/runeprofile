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

/**
 * For queries on `accounts` that a banned player's data must stay out of. Plain
 * text, because `db.query` points every column in it at the table it reads.
 */
export const isNotBanned = sql`not exists (select 1 from bans where bans.account_id = accounts.id)`;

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

  const { shownName, name } = await db.transaction(async (tx) => {
    // Waits for a running sync, which would bring the name back otherwise. A
    // sync that starts later sees the ban.
    const [account] = await tx
      .select({
        username: accounts.username,
        pendingUsername: accounts.pendingUsername,
        reportedName: accounts.reportedName,
      })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .for("update");
    // Someone who waits for their name, or is hidden already, has a made-up one.
    const username =
      account && isPlaceholderUsername(account.username)
        ? (account.pendingUsername ?? account.reportedName ?? account.username)
        : (account?.username ?? ban.username);
    if (!username) throw RuneProfileAccountNotFoundError;

    await tx
      .insert(bans)
      .values({ accountId, username, reason, note, isAutomatic })
      .onConflictDoUpdate({
        target: bans.accountId,
        set: {
          // Banned again while hidden, only the first ban knew the name.
          ...(!isPlaceholderUsername(username) && { username }),
          reason,
          note,
          isAutomatic,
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
      // Last, and before the commit: if this fails, nothing happened yet and
      // they can be banned again. Later on, the name can be someone else's.
      try {
        await renamePlayerModels(env.BUCKET, account.username, hiddenUsername);
      } catch (error) {
        // One of the two files can have moved.
        await renamePlayerModels(
          env.BUCKET,
          hiddenUsername,
          account.username,
        ).catch(() => {});
        throw error;
      }
    }
    return { shownName: account?.username ?? null, name: username };
  });

  if (shownName !== null) {
    await deleteDiffProfileCache(env.KV, accountId).catch((error) => {
      console.error("Failed to delete diff cache:", error);
    });
    if (!isPlaceholderUsername(shownName)) {
      await cascadeFreedName(db, env.BUCKET, env.KV, shownName);
    }
    if (ban.deletesProfile) await deleteProfile(db, env.BUCKET, accountId);
  }

  console.log({
    event: "account_banned",
    account_id: accountId,
    reason,
    automatic: isAutomatic,
    profile_deleted: shownName !== null && ban.deletesProfile,
  });
  return { username: shownName ?? name };
}
