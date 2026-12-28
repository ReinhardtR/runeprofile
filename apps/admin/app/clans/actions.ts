"use server";

import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/require-admin";
import { and, asc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  accounts,
  clanClaims,
  clans,
  getClaimEvidence,
  getClanAccess,
  getRenamedClan,
  giveClan,
  lockClan,
  lower,
} from "@runeprofile/db";

/** Claims to look at, oldest first, with what speaks for and against them. */
export async function getClaims() {
  await requireAdmin();

  const claims = await db
    .select({
      accountId: clanClaims.accountId,
      status: clanClaims.status,
      createdAt: clanClaims.createdAt,
      clanId: clans.id,
      clanName: clans.name,
      username: accounts.username,
      lastSync: accounts.updatedAt,
      profileSince: accounts.createdAt,
      isInClan: sql<boolean>`coalesce(${lower(accounts.clanName)} = ${lower(clans.name)}, false)`,
      memberCount: sql<number>`(select count(*)::int from accounts a where lower(a.clan_name) = ${lower(clans.name)})`,
      currentOwner: sql<
        string | null
      >`(select a.username from accounts a where a.id = ${clans.ownerId})`,
    })
    .from(clanClaims)
    .innerJoin(clans, eq(clans.id, clanClaims.clanId))
    .innerJoin(accounts, eq(accounts.id, clanClaims.accountId))
    // Someone who left can't be approved. Turned down ones stay in sight.
    .where(
      or(
        eq(clanClaims.status, "denied"),
        eq(lower(accounts.clanName), lower(clans.name)),
      ),
    )
    .orderBy(
      sql`case ${clanClaims.status} when 'pending' then 0 else 1 end`,
      asc(clanClaims.createdAt),
    );
  return Promise.all(
    claims.map(async (claim) => {
      const [evidence, access, renamed] = await Promise.all([
        getClaimEvidence(db, claim.accountId),
        getClanAccess(db, claim.accountId),
        getRenamedClan(db, claim.accountId),
      ]);
      return {
        ...claim,
        evidence,
        isGameOwner: claim.isInClan && !!access?.isGameOwner,
        renamedFrom: claim.isInClan ? (renamed?.name ?? null) : null,
      };
    }),
  );
}
export type ClaimRow = Awaited<ReturnType<typeof getClaims>>[number];

/** Clans someone runs, or that are blocked. */
export async function getClans() {
  await requireAdmin();

  return db
    .select({
      id: clans.id,
      name: clans.name,
      claimedAt: clans.claimedAt,
      blockedAt: clans.blockedAt,
      owner: accounts.username,
      staff: sql<
        string[]
      >`(select coalesce(json_agg(a.username order by lower(a.username)), '[]'::json) from clan_staff s join accounts a on a.id = s.account_id where s.clan_id = ${clans.id})`,
      oldNames: sql<
        string[]
      >`(select coalesce(json_agg(n.old_name order by n.changed_at desc), '[]'::json) from clan_name_changes n where n.clan_id = ${clans.id})`,
    })
    .from(clans)
    .leftJoin(accounts, eq(accounts.id, clans.ownerId))
    .where(
      or(
        isNotNull(clans.ownerId),
        isNotNull(clans.blockedAt),
        sql`exists (select 1 from clan_staff s where s.clan_id = ${clans.id})`,
      ),
    )
    .orderBy(asc(lower(clans.name)));
}
export type ClanRow = Awaited<ReturnType<typeof getClans>>[number];

/**
 * Hands the clan to who claimed it, also when someone else has it now. When it
 * is the clan they had under a new name, its page and staff come along.
 */
export async function approveClaim(accountId: string, clanName: string) {
  await requireAdmin();

  await db.transaction(async (tx) => {
    const clan = await lockClan(tx, clanName);
    const [claim] = await tx
      .select({ clanId: clanClaims.clanId })
      .from(clanClaims)
      .where(
        and(
          eq(clanClaims.accountId, accountId),
          eq(clanClaims.clanId, clan.id),
        ),
      )
      .for("update");
    const access = await getClanAccess(tx, accountId);
    const isGameOwner = access?.isGameOwner && access.clanId === clan.id;
    if (!claim || !isGameOwner) throw new Error("No longer the clan's owner");
    await giveClan(tx, clan, accountId);
  });

  revalidatePath("/clans");
}

export async function denyClaim(accountId: string, clanId: number) {
  await requireAdmin();

  await db
    .update(clanClaims)
    .set({ status: "denied" })
    .where(
      and(eq(clanClaims.accountId, accountId), eq(clanClaims.clanId, clanId)),
    );

  revalidatePath("/clans");
}

/** They can claim the clan again. */
export async function forgetClaim(accountId: string, clanId: number) {
  await requireAdmin();

  await db
    .delete(clanClaims)
    .where(
      and(
        eq(clanClaims.accountId, accountId),
        eq(clanClaims.clanId, clanId),
        eq(clanClaims.status, "denied"),
      ),
    );

  revalidatePath("/clans");
}

/** Its page stops showing and nobody can manage it, until it is unblocked. */
export async function blockClan(clanName: string) {
  await requireAdmin();

  await db.transaction(async (tx) => {
    const [known] = await tx
      .select({ clanName: accounts.clanName })
      .from(accounts)
      .where(eq(lower(accounts.clanName), sql`lower(${clanName.trim()})`))
      .limit(1);
    if (!known?.clanName) throw new Error("No clan with that name");
    const clan = await lockClan(tx, known.clanName);
    await tx
      .update(clans)
      .set({ blockedAt: sql`now()` })
      .where(and(eq(clans.id, clan.id), isNull(clans.blockedAt)));
  });

  revalidatePath("/clans");
}

export async function unblockClan(clanId: number) {
  await requireAdmin();

  await db.update(clans).set({ blockedAt: null }).where(eq(clans.id, clanId));

  revalidatePath("/clans");
}

/** Takes the clan from its owner. The staff stay until a new owner decides. */
export async function removeClanOwner(clanId: number) {
  await requireAdmin();

  await db
    .update(clans)
    .set({ ownerId: null, claimedAt: null })
    .where(eq(clans.id, clanId));

  revalidatePath("/clans");
}
