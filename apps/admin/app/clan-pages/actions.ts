"use server";

import { deleteClanImages } from "@/lib/clan-images";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { accounts, clanLooks, clans, lower, supporters } from "@runeprofile/db";

export async function getClanPages() {
  await requireAdmin();

  return db
    .select({
      clanId: clans.id,
      clanName: clans.name,
      isClanBlocked: sql<boolean>`${clans.blockedAt} is not null`,
      owner: sql<
        string | null
      >`(select a.username from accounts a where a.id = ${clans.ownerId})`,
      memberCount: sql<number>`(select count(*)::int from accounts a where lower(a.clan_name) = ${lower(clans.name)})`,
      status: clanLooks.status,
      logo: clanLooks.logo,
      banner: clanLooks.banner,
      links: clanLooks.links,
      updatedAt: clanLooks.updatedAt,
      sponsor: accounts.username,
      isSponsorInClan: sql<boolean>`coalesce(${lower(accounts.clanName)} = ${lower(clans.name)} and not ${accounts.banned}, false)`,
      patreonTier: supporters.patreonTier,
      isPatreonForThis: sql<boolean>`coalesce(${supporters.patreonUserId} = ${clanLooks.patreonUserId}, false)`,
      hasFreeClanPerks: supporters.hasFreeClanPerks,
    })
    .from(clanLooks)
    .innerJoin(clans, eq(clans.id, clanLooks.clanId))
    .leftJoin(accounts, eq(accounts.id, clanLooks.sponsorId))
    .leftJoin(supporters, eq(supporters.accountId, clanLooks.sponsorId))
    .orderBy(
      sql`case ${clanLooks.status} when 'pending' then 0 when 'approved' then 1 else 2 end`,
      clanLooks.updatedAt,
    );
}

export type ClanPageRow = Awaited<ReturnType<typeof getClanPages>>[number];

/**
 * Lets a clan's page show. Takes the time of the version on screen, so one that
 * changed in the meantime isn't approved unseen.
 */
export async function approveClanPage(clanId: number, updatedAt: string) {
  await requireAdmin();

  const approved = await db
    .update(clanLooks)
    .set({ status: "approved" })
    .where(
      and(
        eq(clanLooks.clanId, clanId),
        eq(clanLooks.status, "pending"),
        eq(clanLooks.updatedAt, updatedAt),
      ),
    )
    .returning({ clanId: clanLooks.clanId });
  if (approved.length === 0) throw new Error("The page changed");

  revalidatePath("/clan-pages");
}

/** Takes everything off a clan's page, and stops the clan from changing it. */
export async function blockClanPage(clanId: number) {
  await requireAdmin();

  const images = await db.transaction(async (tx) => {
    const [page] = await tx
      .select({ logo: clanLooks.logo, banner: clanLooks.banner })
      .from(clanLooks)
      .where(eq(clanLooks.clanId, clanId))
      .for("update");
    await tx
      .update(clanLooks)
      .set({ status: "blocked", logo: null, banner: null, links: {} })
      .where(eq(clanLooks.clanId, clanId));
    return page ? [page.logo, page.banner] : [];
  });
  await deleteClanImages(images);

  revalidatePath("/clan-pages");
}

/** Lets the clan change its page again. It still has to be approved. */
export async function unblockClanPage(clanId: number) {
  await requireAdmin();

  await db
    .update(clanLooks)
    .set({ status: "pending" })
    .where(and(eq(clanLooks.clanId, clanId), eq(clanLooks.status, "blocked")));

  revalidatePath("/clan-pages");
}
