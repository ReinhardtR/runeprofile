"use server";

import { apiAdmin } from "@/lib/api-admin.server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { accounts, bans, refusedProfiles } from "@runeprofile/db";
import type { BanReason } from "@runeprofile/runescape";

export async function getBans() {
  await requireAdmin();

  return db
    .select({
      accountId: bans.accountId,
      username: bans.username,
      reason: bans.reason,
      note: bans.note,
      isAutomatic: bans.isAutomatic,
      createdAt: bans.createdAt,
      hasProfile: sql<boolean>`${accounts.id} is not null`,
    })
    .from(bans)
    .leftJoin(accounts, eq(accounts.id, bans.accountId))
    .orderBy(desc(bans.createdAt), bans.username);
}
export type BanRow = Awaited<ReturnType<typeof getBans>>[number];

export async function getRefusedProfiles() {
  await requireAdmin();

  return db
    .select()
    .from(refusedProfiles)
    .orderBy(refusedProfiles.isAllowed, desc(refusedProfiles.lastRefusedAt));
}
export type RefusedRow = Awaited<ReturnType<typeof getRefusedProfiles>>[number];

/**
 * Goes through the API, which knows how to take a profile off the site. Returns
 * an error instead of throwing it: Next.js hides thrown ones in production.
 */
export async function banAccount(params: {
  accountId: string;
  reason: BanReason;
  note: string | null;
  deletesProfile: boolean;
}): Promise<{ error?: string }> {
  await requireAdmin();

  try {
    await apiAdmin().banAccount(params);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error(`[ban] ${error}`);
    return { error };
  } finally {
    revalidatePath("/bans");
    revalidatePath("/accounts");
  }
  return {};
}

/** A hidden profile gets its name and clan back at the next sync. */
export async function unbanAccount(accountId: string) {
  await requireAdmin();

  await db.delete(bans).where(eq(bans.accountId, accountId));
  revalidatePath("/bans");
  revalidatePath("/accounts");
}

/** Lets a player who turned out to be real make a profile after all. */
export async function setRefusedProfileAllowed(
  accountId: string,
  isAllowed: boolean,
) {
  await requireAdmin();

  await db
    .update(refusedProfiles)
    .set({ isAllowed })
    .where(eq(refusedProfiles.accountId, accountId));
  revalidatePath("/bans");
}
