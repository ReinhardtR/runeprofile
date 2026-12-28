import { and, asc, count, eq, ne, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  clanClaims,
  clanStaff,
  clans,
  getClaimEvidence,
  getClanAccess,
  getRenamedClan,
  giveClan,
  lockClan,
  lower,
  setClanStaff,
} from "@runeprofile/db";
import { CLAN_OWNER_RANK, MAX_CLAN_STAFF } from "@runeprofile/runescape";

import {
  RuneProfileAccountNotFoundError,
  RuneProfileClanBlockedError,
  RuneProfileClanStaffFullError,
  RuneProfileNotClanMemberError,
  RuneProfileNotClanOwnerError,
} from "~/lib/errors";

const MEMBERS_TO_TELL_US = 5;

/** What a logged in player sees about running the clan they are in. */
export async function getClanManagement(db: Database, accountId: string) {
  const access = await getClanAccess(db, accountId);
  if (!access) throw RuneProfileAccountNotFoundError;
  const { clanName, clanId, role, isGameOwner, isBlocked } = access;
  if (!clanName) return null;

  const mayClaim = isGameOwner && role !== "owner";
  const [claim, renamed, staff] = await Promise.all([
    mayClaim && clanId
      ? db.query.clanClaims.findFirst({
          where: and(
            eq(clanClaims.accountId, accountId),
            eq(clanClaims.clanId, clanId),
          ),
          columns: { status: true },
        })
      : null,
    mayClaim ? getRenamedClan(db, accountId) : null,
    role && clanId
      ? db
          .select({
            username: accounts.username,
            // They keep their role, but can't use it until they are back.
            isInClan: sql<boolean>`coalesce(${lower(accounts.clanName)} = ${clanName.toLowerCase()}, false)`,
          })
          .from(clanStaff)
          .innerJoin(accounts, eq(accounts.id, clanStaff.accountId))
          .where(eq(clanStaff.clanId, clanId))
          .orderBy(asc(lower(accounts.username)))
      : [],
  ]);
  return {
    role,
    isBlocked,
    canClaim: mayClaim && !isBlocked && !claim,
    /** What the clan they claimed was called, when it has another name now. */
    renamedFrom: renamed?.name ?? null,
    /** Set while an admin has to look at the claim, or turned it down. */
    claim: claim?.status ?? null,
    staff,
  };
}

/**
 * Claims the clan this player is in. Approved right away when enough members
 * back it up, otherwise an admin looks at it. Returns the clan and player when
 * an admin should hear about that.
 */
export async function claimClan(db: Database, accountId: string) {
  return db.transaction(async (tx) => {
    const before = await getClanAccess(tx, accountId);
    if (!before) throw RuneProfileAccountNotFoundError;
    if (!before.clanName) throw RuneProfileNotClanOwnerError;
    const clan = await lockClan(tx, before.clanName);

    // Again, now that nobody else can change the clan.
    const access = await getClanAccess(tx, accountId);
    if (access?.isBlocked) throw RuneProfileClanBlockedError;
    if (access?.clanName !== before.clanName || !access.isGameOwner) {
      throw RuneProfileNotClanOwnerError;
    }
    if (access.role === "owner") return null;

    const isMine = and(
      eq(clanClaims.accountId, accountId),
      eq(clanClaims.clanId, clan.id),
    );
    const [claim] = await tx.select().from(clanClaims).where(isMine);
    // Whatever members say later, an admin already decided.
    if (claim?.status === "denied") return null;

    // Taking over from someone who is still the owner here is never automatic.
    const isFree = !clan.ownerId || !(await isStillOwner(tx, clan.ownerId));
    if (isFree && (await getClaimEvidence(tx, accountId)).isEnough) {
      await giveClan(tx, clan, accountId);
      return null;
    }

    if (claim) return null;
    await tx.insert(clanClaims).values({ accountId, clanId: clan.id });
    // Anyone can make up a clan, and shouldn't get to bother us with it. The
    // admin app lists those too.
    const members = await tx.$count(
      accounts,
      eq(lower(accounts.clanName), clan.name.toLowerCase()),
    );
    return members >= MEMBERS_TO_TELL_US
      ? { clanName: clan.name, username: access.username }
      : null;
  });
}

/**
 * Renames a clan someone claimed once its owner and enough members are in one
 * with another name. That takes as much as a claim on the new name would, or it
 * would be the easy way to get one.
 */
export async function followRename(db: Database, clanName: string) {
  const [owner] = await db
    .select({ accountId: accounts.id })
    .from(accounts)
    .innerJoin(clans, eq(clans.ownerId, accounts.id))
    .where(
      and(
        eq(lower(accounts.clanName), clanName.toLowerCase()),
        eq(accounts.clanRank, CLAN_OWNER_RANK),
        ne(lower(clans.name), clanName.toLowerCase()),
      ),
    )
    .limit(1);
  if (!owner || !(await getRenamedClan(db, owner.accountId))) return;
  if (!(await getClaimEvidence(db, owner.accountId)).isEnough) return;
  await claimClan(db, owner.accountId);
}

async function isStillOwner(
  db: Pick<Database, "select">,
  accountId: string,
): Promise<boolean> {
  const access = await getClanAccess(db as Database, accountId);
  return access?.role === "owner";
}

/** Runs a change by the owner, who can't lose the clan while it happens. */
async function asOwner<T>(
  db: Database,
  accountId: string,
  change: (
    tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
    clan: typeof clans.$inferSelect,
  ) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    const before = await getClanAccess(tx, accountId);
    if (before?.role !== "owner") throw RuneProfileNotClanOwnerError;
    const clan = await lockClan(tx, before.clanName!);
    const access = await getClanAccess(tx, accountId);
    if (access?.role !== "owner" || access.clanName !== before.clanName) {
      throw RuneProfileNotClanOwnerError;
    }
    return change(tx, clan);
  });
}

/** Lets a member of the owner's clan help run it. */
export const addClanStaff = (db: Database, ownerId: string, member: string) =>
  asOwner(db, ownerId, async (tx, clan) => {
    const [account] = await tx
      .select({ id: accounts.id, rank: accounts.clanRank })
      .from(accounts)
      .where(
        and(
          eq(lower(accounts.username), member.toLowerCase()),
          eq(lower(accounts.clanName), clan.name.toLowerCase()),
          eq(accounts.banned, false),
        ),
      );
    if (!account || account.id === ownerId) throw RuneProfileNotClanMemberError;

    const [others] = await tx
      .select({ count: count() })
      .from(clanStaff)
      .where(
        and(
          eq(clanStaff.clanId, clan.id),
          sql`${clanStaff.accountId} <> ${account.id}`,
        ),
      );
    if (others!.count >= MAX_CLAN_STAFF) throw RuneProfileClanStaffFullError;
    await setClanStaff(tx, clan.id, account.id);
  });

export const removeClanStaff = (
  db: Database,
  ownerId: string,
  member: string,
) =>
  asOwner(db, ownerId, async (tx, clan) => {
    const removed = await tx
      .delete(clanStaff)
      .where(
        and(
          eq(clanStaff.clanId, clan.id),
          sql`${clanStaff.accountId} in (select id from accounts where lower(username) = ${member.toLowerCase()})`,
        ),
      )
      .returning({ accountId: clanStaff.accountId });
    if (removed.length === 0) throw RuneProfileNotClanMemberError;
  });
