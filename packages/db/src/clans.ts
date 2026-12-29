import { type SQL, and, eq, ne, sql } from "drizzle-orm";
import { type AnyPgColumn, alias } from "drizzle-orm/pg-core";

import { CLAN_OWNER_RANK } from "@runeprofile/runescape";

import type { Database } from "./drizzle";
import { lower } from "./helpers";
import {
  accounts,
  clanClaims,
  clanLooks,
  clanNameChanges,
  clanReports,
  clanStaff,
  clans,
  discordWatches,
  nameChanges,
} from "./schema";

type Executor = Pick<
  Database,
  "select" | "insert" | "update" | "delete" | "execute"
>;
type Clan = typeof clans.$inferSelect;

/** How many members have to agree before a claim needs no admin. */
const ENOUGH_MEMBERS = 5;
/** What counts as recent, and how old a profile must be to count at all. */
const RECENT = sql`now() - interval '30 days'`;

/** The game treats these the same, and not every client sends the same one. */
const nameKey = (name: SQL | AnyPgColumn) =>
  sql`lower(translate(${name}, '_' || chr(160), '  '))`;

/** The clan a player is in, their rank in the game and what we gave them. */
export async function getClanAccess(db: Executor, accountId: string) {
  const [row] = await db
    .select({
      username: accounts.username,
      clanName: accounts.clanName,
      clanRank: accounts.clanRank,
      isBanned: accounts.banned,
      clanId: clans.id,
      ownerId: clans.ownerId,
      blockedAt: clans.blockedAt,
      staffOf: clanStaff.accountId,
    })
    .from(accounts)
    .leftJoin(clans, eq(lower(clans.name), lower(accounts.clanName)))
    .leftJoin(
      clanStaff,
      and(eq(clanStaff.accountId, accounts.id), eq(clanStaff.clanId, clans.id)),
    )
    .where(eq(accounts.id, accountId));
  if (!row) return null;

  const { clanName, clanRank, isBanned, ownerId, blockedAt, staffOf } = row;
  const isGameOwner = !!clanName && clanRank === CLAN_OWNER_RANK && !isBanned;
  const isBlocked = !!blockedAt;
  const isOwner = isGameOwner && !isBlocked && ownerId === accountId;
  const isStaff = !!staffOf && !isBlocked && !isBanned;
  return {
    username: row.username,
    clanName,
    /** Null until someone claims the clan or gets a role in it. */
    clanId: row.clanId,
    isBlocked,
    /** Their own game says so, which anyone can make up. */
    isGameOwner,
    role: isOwner ? ("owner" as const) : isStaff ? ("staff" as const) : null,
  };
}

/**
 * What speaks for and against this player owning the clan they are in. Everyone
 * sends their own data, so it is other members who have to back it up. They only
 * know the owner's name, and a free name can be taken by any profile, so the
 * profile has to be known under that name for a while too.
 */
export async function getClaimEvidence(db: Executor, accountId: string) {
  const isOther = and(
    eq(lower(accounts.clanName), sql`c.key`),
    ne(accounts.id, accountId),
    eq(accounts.banned, false),
    sql`${accounts.updatedAt} > ${RECENT}`,
  );
  const isKnown = sql`${accounts.createdAt} < ${RECENT}`;
  const [row] = await db
    .select({
      agree: sql<number>`(count(*) filter (where r.owner = c.username and ${isKnown}))::int`,
      disagree: sql<number>`(count(*) filter (where r.owner <> c.username))::int`,
      otherOwners: sql<
        string[]
      >`coalesce(json_agg(${accounts.username}) filter (where ${accounts.clanRank} = ${CLAN_OWNER_RANK}), '[]'::json)`,
      isKnownPlayer: sql<boolean>`coalesce(bool_and(c.is_known), false)`,
    })
    .from(
      sql`(select lower(a.clan_name) as key, ${nameKey(sql`a.username`)} as username,
        a.created_at < ${RECENT} and not exists (select 1 from ${nameChanges} n where n.account_id = a.id and n.changed_at > ${RECENT}) as is_known
        from accounts a where a.id = ${accountId}) c`,
    )
    .leftJoin(accounts, isOther)
    .leftJoin(
      sql`lateral (select ${nameKey(sql`last.owner_name`)} as owner
        from ${clanReports} last
        where last.account_id = ${accounts.id} and lower(last.clan_name) = c.key
          and last.reported_at > ${RECENT}
        order by last.reported_at desc limit 1) r`,
      sql`true`,
    );
  const evidence = row!;
  return {
    ...evidence,
    isEnough:
      evidence.isKnownPlayer &&
      evidence.agree >= ENOUGH_MEMBERS &&
      evidence.disagree === 0 &&
      evidence.otherOwners.length === 0,
  };
}

/**
 * The clan this player claimed, when it goes by another name now: they still
 * joined it on the same day. Not when they reported the old name only on that
 * day, as they could have left it and joined another.
 */
export async function getRenamedClan(db: Executor, accountId: string) {
  const before = alias(clanReports, "before");
  const [clan] = await db
    .select({ id: clans.id, name: clans.name })
    .from(clans)
    .innerJoin(accounts, eq(accounts.id, clans.ownerId))
    .innerJoin(
      clanReports,
      and(
        eq(clanReports.accountId, accounts.id),
        eq(lower(clanReports.clanName), lower(accounts.clanName)),
      ),
    )
    .innerJoin(
      before,
      and(
        eq(before.accountId, accounts.id),
        eq(lower(before.clanName), lower(clans.name)),
        eq(before.joinedOn, clanReports.joinedOn),
        sql`${before.reportedAt}::date > ${before.joinedOn}`,
      ),
    )
    .where(
      and(
        eq(clans.ownerId, accountId),
        ne(lower(clans.name), lower(accounts.clanName)),
      ),
    )
    .limit(1);
  return clan ?? null;
}

/** Makes sure a clan has a row, and holds it until the transaction ends. */
export async function lockClan(tx: Executor, clanName: string): Promise<Clan> {
  await tx.insert(clans).values({ name: clanName }).onConflictDoNothing();
  const [clan] = await tx
    .select()
    .from(clans)
    .where(eq(lower(clans.name), sql`lower(${clanName})`))
    .for("update");
  return clan!;
}

/**
 * Hands a clan to a player, who gives up any other. When it is the clan they
 * already had under a new name, that one is renamed instead, so its page and
 * staff come along. Lock the clan first.
 */
export async function giveClan(tx: Executor, clan: Clan, accountId: string) {
  const renamed = await getRenamedClan(tx, accountId);
  if (renamed && !(await isInUse(tx, clan))) {
    // Whoever was turned down, under either name, stays turned down.
    await tx
      .delete(clanClaims)
      .where(
        and(
          eq(clanClaims.clanId, clan.id),
          eq(clanClaims.accountId, accountId),
        ),
      );
    await tx.execute(sql`
      insert into clan_claims (account_id, clan_id, status, created_at)
      select account_id, ${renamed.id}, status, created_at
      from clan_claims where clan_id = ${clan.id}
      on conflict (account_id, clan_id) do update set status = 'denied'
      where excluded.status = 'denied'`);
    await tx.delete(clans).where(eq(clans.id, clan.id));
    await tx
      .update(clans)
      .set({ name: clan.name })
      .where(eq(clans.id, renamed.id));
    await tx.insert(clanNameChanges).values({
      clanId: renamed.id,
      oldName: renamed.name,
      newName: clan.name,
    });
    await moveWatches(tx, renamed.name, clan.name);
    return;
  }

  await tx
    .update(clans)
    .set({ ownerId: null, claimedAt: null })
    .where(and(eq(clans.ownerId, accountId), ne(clans.id, clan.id)));
  await tx
    .update(clans)
    .set({ ownerId: accountId, claimedAt: sql`now()` })
    .where(eq(clans.id, clan.id));
  await tx
    .delete(clanClaims)
    .where(
      and(eq(clanClaims.accountId, accountId), eq(clanClaims.clanId, clan.id)),
    );
  // Owners don't need it, and shouldn't keep it when they hand the clan over.
  await tx.delete(clanStaff).where(eq(clanStaff.accountId, accountId));
}

/** Discord channels that follow a clan do so by name, so they need the new one. */
async function moveWatches(tx: Executor, oldName: string, newName: string) {
  const isOld = and(
    eq(discordWatches.targetType, "clan"),
    eq(lower(discordWatches.targetId), oldName.toLowerCase()),
  );
  // A channel can already follow the new name.
  await tx.execute(sql`
    insert into discord_watches (id, channel_id, target_type, target_id)
    select gen_random_uuid(), channel_id, 'clan', ${newName.toLowerCase()}
    from discord_watches where ${isOld}
    on conflict do nothing`);
  await tx.delete(discordWatches).where(isOld);
}

/** Whether a clan has anything we would lose with it. */
async function isInUse(tx: Executor, clan: Clan) {
  if (clan.ownerId || clan.blockedAt) return true;
  const [look] = await tx
    .select({ clanId: clanLooks.clanId })
    .from(clanLooks)
    .where(eq(clanLooks.clanId, clan.id));
  const [staff] = await tx
    .select({ clanId: clanStaff.clanId })
    .from(clanStaff)
    .where(eq(clanStaff.clanId, clan.id))
    .limit(1);
  return !!look || !!staff;
}

/** Gives a player a role in the clan they are in. Lock the clan first. */
export async function setClanStaff(
  tx: Executor,
  clanId: number,
  accountId: string,
) {
  await tx
    .insert(clanStaff)
    .values({ accountId, clanId })
    .onConflictDoUpdate({ target: clanStaff.accountId, set: { clanId } });
}
