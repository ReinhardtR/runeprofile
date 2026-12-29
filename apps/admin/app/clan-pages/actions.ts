"use server";

import { deleteClanImages } from "@/lib/clan-images";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { accounts, clanPages, lower, supporters } from "@runeprofile/db";
import { CLAN_OWNER_RANK } from "@runeprofile/runescape";

export async function getClanPages() {
  await requireAdmin();

  const inSameClan = sql`lower(a.clan_name) = lower(${clanPages.clanName})`;
  return db
    .select({
      accountId: clanPages.accountId,
      clanName: clanPages.clanName,
      status: clanPages.status,
      logo: clanPages.logo,
      banner: clanPages.banner,
      links: clanPages.links,
      updatedAt: clanPages.updatedAt,
      username: accounts.username,
      lastSync: accounts.updatedAt,
      isInClan: sql<boolean>`coalesce(${lower(accounts.clanName)} = ${lower(clanPages.clanName)}, false)`,
      isOwner: sql<boolean>`coalesce(${accounts.clanRank} = ${CLAN_OWNER_RANK}, false)`,
      isClanEditor: supporters.isClanEditor,
      // Whose version is approved now, if it isn't this one.
      replaces: sql<
        string | null
      >`(select a.username from clan_pages p join accounts a on a.id = p.account_id where p.status = 'approved' and lower(p.clan_name) = lower(${clanPages.clanName}) and p.account_id <> ${clanPages.accountId})`,
      patreonTier: supporters.patreonTier,
      hasPatreonClanPage: supporters.hasPatreonClanPage,
      hasFreeClanPerks: supporters.hasFreeClanPerks,
      memberCount: sql<number>`(select count(*)::int from accounts a where ${inSameClan})`,
      // Ranks come from each player's own plugin, so an old owner who stopped
      // playing still says so, and someone could make it up.
      otherOwners: sql<
        string[]
      >`(select coalesce(json_agg(a.username), '[]'::json) from accounts a where ${inSameClan} and a.clan_rank = ${CLAN_OWNER_RANK} and a.id <> ${clanPages.accountId})`,
    })
    .from(clanPages)
    .innerJoin(accounts, eq(accounts.id, clanPages.accountId))
    .leftJoin(supporters, eq(supporters.accountId, clanPages.accountId))
    .orderBy(
      sql`case ${clanPages.status} when 'pending' then 0 when 'approved' then 1 else 2 end`,
      clanPages.updatedAt,
    );
}

export type ClanPageRow = Awaited<ReturnType<typeof getClanPages>>[number];

/**
 * Lets a clan's page show. Takes the clan name and time of the version on
 * screen, so one that changed in the meantime isn't approved unseen.
 */
export async function approveClanPage(
  accountId: string,
  { clanName, updatedAt }: Pick<ClanPageRow, "clanName" | "updatedAt">,
) {
  await requireAdmin();

  await db.transaction(async (tx) => {
    // A clan has one page, so this replaces the version of someone else.
    await tx
      .update(clanPages)
      .set({ status: "pending" })
      .where(
        and(
          eq(lower(clanPages.clanName), clanName.toLowerCase()),
          eq(clanPages.status, "approved"),
          ne(clanPages.accountId, accountId),
        ),
      );
    const approved = await tx
      .update(clanPages)
      .set({ status: "approved" })
      .where(
        and(
          eq(clanPages.accountId, accountId),
          eq(clanPages.status, "pending"),
          eq(clanPages.clanName, clanName),
          eq(clanPages.updatedAt, updatedAt),
        ),
      )
      .returning({ status: clanPages.status });
    if (approved.length === 0) tx.rollback();
  });

  revalidatePath("/clan-pages");
}

/** Takes everything off a clan's page, and stops its owner from changing it. */
export async function blockClanPage(accountId: string) {
  await requireAdmin();

  const images = await db.transaction(async (tx) => {
    const [page] = await tx
      .select({ logo: clanPages.logo, banner: clanPages.banner })
      .from(clanPages)
      .where(eq(clanPages.accountId, accountId))
      .for("update");
    await tx
      .update(clanPages)
      .set({ status: "blocked", logo: null, banner: null, links: {} })
      .where(eq(clanPages.accountId, accountId));
    return page ? [page.logo, page.banner] : [];
  });
  await deleteClanImages(images);

  revalidatePath("/clan-pages");
}

/** Lets the owner change their page again. It still has to be approved. */
export async function unblockClanPage(accountId: string) {
  await requireAdmin();

  await db
    .update(clanPages)
    .set({ status: "pending" })
    .where(
      and(eq(clanPages.accountId, accountId), eq(clanPages.status, "blocked")),
    );

  revalidatePath("/clan-pages");
}
