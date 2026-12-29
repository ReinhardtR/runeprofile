"use server";

import { deleteClanImages } from "@/lib/clan-images";
import { db } from "@/lib/db";
import { invalidateDiffCache } from "@/lib/invalidate-diff-cache";
import { createPetModelKey, createPlayerModelKey } from "@/lib/model-keys";
import { holder, holderJoin } from "@/lib/pending-names.server";
import { requireAdmin } from "@/lib/require-admin";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { eq, like, sql } from "drizzle-orm";

import {
  achievementDiaryTiers,
  activities,
  bans,
  bossRecords,
  combatAchievementTiers,
  combatAchievementVarps,
  items,
  lower,
  playerDiaries,
  playerItems,
  playerQuests,
  playerSkills,
  quests,
  skills,
  supporters,
} from "@runeprofile/db";
import { accounts } from "@runeprofile/db";

export async function deleteAccount(id: string) {
  await requireAdmin();

  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    columns: { username: true },
    with: { clanPage: { columns: { logo: true, banner: true } } },
  });
  if (!account) {
    throw new Error("Account not found");
  }
  await Promise.all([
    db
      .delete(achievementDiaryTiers)
      .where(eq(achievementDiaryTiers.accountId, id)),
    db.delete(playerDiaries).where(eq(playerDiaries.accountId, id)),
    db
      .delete(combatAchievementTiers)
      .where(eq(combatAchievementTiers.accountId, id)),
    db
      .delete(combatAchievementVarps)
      .where(eq(combatAchievementVarps.accountId, id)),
    db.delete(bossRecords).where(eq(bossRecords.accountId, id)),
    db.delete(items).where(eq(items.accountId, id)),
    db.delete(playerItems).where(eq(playerItems.accountId, id)),
    db.delete(quests).where(eq(quests.accountId, id)),
    db.delete(playerQuests).where(eq(playerQuests.accountId, id)),
    db.delete(skills).where(eq(skills.accountId, id)),
    db.delete(playerSkills).where(eq(playerSkills.accountId, id)),
    db.delete(activities).where(eq(activities.accountId, id)),
  ]);
  await db.delete(accounts).where(eq(accounts.id, id));

  await invalidateDiffCache(id);

  await deleteClanImages(Object.values(account.clanPage ?? {}));

  // Delete player model files from R2 bucket
  try {
    const { env } = getCloudflareContext();
    await Promise.all([
      env.BUCKET.delete(createPlayerModelKey(account.username)),
      env.BUCKET.delete(createPetModelKey(account.username)),
    ]);
  } catch (error) {
    console.error("Failed to delete model files:", error);
    // Don't throw - account is already deleted from DB
  }

  return { username: account.username };
}

export async function updateAccount(
  id: string,
  updates: {
    username?: string;
    clanName?: string | null;
    clanRank?: number | null;
    clanIcon?: number | null;
    clanTitle?: string | null;
    groupName?: string | null;
  },
) {
  await requireAdmin();

  // Check if account exists
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    columns: { id: true, username: true },
  });
  if (!account) {
    throw new Error("Account not found");
  }

  // If username is being updated, check if it's already taken
  if (updates.username && updates.username !== account.username) {
    const existingAccount = await db.query.accounts.findFirst({
      where: eq(lower(accounts.username), updates.username.toLowerCase()),
      columns: { id: true },
    });

    if (existingAccount && existingAccount.id !== id) {
      throw new Error("Username is already taken");
    }
  }

  // Update the account
  await db.update(accounts).set(updates).where(eq(accounts.id, id));

  await invalidateDiffCache(id);

  // Rename player model files if username changed
  if (updates.username && updates.username !== account.username) {
    const oldKey = createPlayerModelKey(account.username);
    const newKey = createPlayerModelKey(updates.username);

    if (oldKey !== newKey) {
      try {
        const bucket = getCloudflareContext().env.BUCKET;
        await Promise.all([
          renameFile(bucket, oldKey, newKey),
          renameFile(
            bucket,
            createPetModelKey(account.username),
            createPetModelKey(updates.username),
          ),
        ]);
      } catch {
        console.error("Failed to rename model files");
      }
    }
  }

  return { updated: true };
}

async function renameFile(bucket: R2Bucket, oldKey: string, newKey: string) {
  const file = await bucket.get(oldKey);
  if (!file) return;
  const data = await file.arrayBuffer();
  await bucket.put(newKey, data);
  await bucket.delete(oldKey);
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function searchAccounts(q: string) {
  await requireAdmin();

  const raw = q.trim();
  if (!raw) return [];

  const selectFields = {
    id: accounts.id,
    username: accounts.username,
    bannedName: bans.username,
    clanName: accounts.clanName,
    clanRank: accounts.clanRank,
    clanIcon: accounts.clanIcon,
    clanTitle: accounts.clanTitle,
    groupName: accounts.groupName,
    forceResync: sql<boolean>`(${accounts.forceResync} or ${accounts.forceResyncItems})`,
    isEarlySupporter: sql<boolean>`coalesce(${supporters.isEarlySupporter}, false)`,
    hasFreeClanPerks: sql<boolean>`coalesce(${supporters.hasFreeClanPerks}, false)`,
    isClanEditor: sql<boolean>`coalesce(${supporters.isClanEditor}, false)`,
    updatedAt: accounts.updatedAt,
    // Name conflict: the name this account wants, and who currently holds it.
    pendingUsername: accounts.pendingUsername,
    holderUsername: holder.username,
    holderUpdatedAt: holder.updatedAt,
  };

  // If it looks like a full UUID, search by id.
  if (UUID_REGEX.test(raw)) {
    return db
      .select(selectFields)
      .from(accounts)
      .leftJoin(holder, holderJoin)
      .leftJoin(supporters, eq(supporters.accountId, accounts.id))
      .leftJoin(bans, eq(bans.accountId, accounts.id))
      .where(eq(accounts.id, raw))
      .limit(1);
  }

  // If it's a short hex-like (possible id prefix) >=4 chars, attempt prefix match on id.
  if (/^[0-9a-f-]{4,}$/i.test(raw) && raw.length < 36) {
    return db
      .select(selectFields)
      .from(accounts)
      .leftJoin(holder, holderJoin)
      .leftJoin(supporters, eq(supporters.accountId, accounts.id))
      .leftJoin(bans, eq(bans.accountId, accounts.id))
      .where(like(accounts.id, `${raw}%`))
      .limit(25);
  }

  // Otherwise treat as username substring search (case-insensitive).
  // Order by: exact match first, then prefix matches, then substring matches.
  const term = raw.toLowerCase();
  return (
    db
      .select(selectFields)
      .from(accounts)
      .leftJoin(holder, holderJoin)
      .leftJoin(supporters, eq(supporters.accountId, accounts.id))
      .leftJoin(bans, eq(bans.accountId, accounts.id))
      // A ban takes the name off the profile.
      .where(
        sql`(lower(${accounts.username}) like ${`%${term}%`} or lower(${bans.username}) like ${`%${term}%`})`,
      )
      .orderBy(
        sql`CASE
        WHEN lower(coalesce(${bans.username}, ${accounts.username})) = ${term} THEN 0
        WHEN lower(coalesce(${bans.username}, ${accounts.username})) LIKE ${`${term}%`} THEN 1
        ELSE 2
      END`,
        accounts.username,
      )
      .limit(25)
  );
}

export async function toggleForceResync(id: string) {
  await requireAdmin();

  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    columns: { id: true, forceResync: true, forceResyncItems: true },
  });
  if (!account) {
    throw new Error("Account not found");
  }

  const newValue = !(account.forceResync || account.forceResyncItems);
  await db
    .update(accounts)
    .set({ forceResync: newValue, forceResyncItems: newValue })
    .where(eq(accounts.id, id));

  await invalidateDiffCache(id);

  return { forceResync: newValue };
}

/** Ko-fi donors from before Patreon keep the supporter perks for life. */
export async function setEarlySupporter(id: string, isEarlySupporter: boolean) {
  await requireAdmin();

  await db
    .insert(supporters)
    .values({ accountId: id, isEarlySupporter })
    .onConflictDoUpdate({
      target: supporters.accountId,
      set: { isEarlySupporter },
    });

  return { isEarlySupporter };
}

/** Lets a clan owner customize their clan's page without a Patreon. */
export async function setFreeClanPerks(id: string, hasFreeClanPerks: boolean) {
  await requireAdmin();

  await db
    .insert(supporters)
    .values({ accountId: id, hasFreeClanPerks })
    .onConflictDoUpdate({
      target: supporters.accountId,
      set: { hasFreeClanPerks },
    });

  return { hasFreeClanPerks };
}

/** Lets someone who isn't the owner change the page of the clan they are in. */
export async function setClanEditor(id: string, isClanEditor: boolean) {
  await requireAdmin();

  await db
    .insert(supporters)
    .values({ accountId: id, isClanEditor })
    .onConflictDoUpdate({
      target: supporters.accountId,
      set: { isClanEditor },
    });

  return { isClanEditor };
}
