import { and, eq, isNotNull, ne, sql } from "drizzle-orm";

import {
  Database,
  accounts,
  clanLooks,
  clans,
  lower,
  supporters,
} from "@runeprofile/db";
import {
  Cosmetics,
  MAX_PATREON_PROFILES,
  SupportTier,
  SupporterBadge,
  parseStoredCosmetics,
} from "@runeprofile/runescape";

import {
  RuneProfileAccountNotFoundError,
  RuneProfileClanPageElsewhereError,
  RuneProfilePatreonStateError,
  RuneProfileSupportRequiredError,
} from "~/lib/errors";

type Support = Pick<
  typeof supporters.$inferSelect,
  "cosmetics" | "isEarlySupporter" | "patreonTier"
>;

/** What `getPerks` needs, for relational queries. */
export const supportColumns = {
  cosmetics: true,
  isEarlySupporter: true,
  patreonTier: true,
} as const;

/** What `getPerks` needs, for a select that left joins `supporters`. */
export const supportSelection = {
  cosmetics: supporters.cosmetics,
  isEarlySupporter: supporters.isEarlySupporter,
  patreonTier: supporters.patreonTier,
};

const getBadge = (support: Support): SupporterBadge | null =>
  support.isEarlySupporter
    ? "early-supporter"
    : support.patreonTier
      ? "supporter"
      : null;

export type Perks = Cosmetics & { badge: SupporterBadge };

/** What everyone gets to see on a supporter. Null without active support. */
export function getPerks(support: Support | null | undefined): Perks | null {
  const badge = support && getBadge(support);
  return badge ? { ...parseStoredCosmetics(support.cosmetics), badge } : null;
}

/** The part of the perks that shows next to a name in a list. */
export function getNamePerks(support: Support | null | undefined) {
  const perks = getPerks(support);
  return perks && { badge: perks.badge, nameEffect: perks.nameEffect };
}

/** The same for a player whose model shows too, with what is at their feet. */
export function getModelPerks(support: Support | null | undefined) {
  const perks = getPerks(support);
  return perks && { ...getNamePerks(support)!, backdrop: perks.backdrop };
}

/** For the Discord cards, which would rather miss a badge than not be drawn. */
export async function getSupporterBadge(db: Database, accountId: string) {
  try {
    const support = await db.query.supporters.findFirst({
      where: eq(supporters.accountId, accountId),
      columns: supportColumns,
    });
    return getPerks(support)?.badge;
  } catch (error) {
    console.error("Could not look up the supporter badge:", error);
    return undefined;
  }
}

/** What a logged in player sees about their own profile. */
export async function getCustomization(db: Database, accountId: string) {
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { username: true },
    with: {
      supporter: { columns: { ...supportColumns, patreonUserId: true } },
    },
  });
  if (!account) throw RuneProfileAccountNotFoundError;
  const { username, supporter } = account;
  return {
    username,
    badge: supporter ? getBadge(supporter) : null,
    cosmetics: parseStoredCosmetics(supporter?.cosmetics),
    patreon: await getPatreonConnection(db, accountId, supporter),
  };
}

/** Saves a look. Checks support here, whatever the page allowed. */
export async function saveCosmetics(
  db: Database,
  accountId: string,
  cosmetics: Cosmetics,
) {
  const saved = await db
    .update(supporters)
    .set({ cosmetics })
    .where(
      and(
        eq(supporters.accountId, accountId),
        sql`(${supporters.isEarlySupporter} or ${supporters.patreonTier} is not null)`,
      ),
    )
    .returning({ accountId: supporters.accountId });
  if (saved.length === 0) throw RuneProfileSupportRequiredError;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** The other profiles a Patreon is connected to. */
const getOtherProfiles = (
  db: Database | Tx,
  accountId: string,
  patreonUserId: string,
) =>
  db
    .select({
      accountId: supporters.accountId,
      username: accounts.username,
      tier: supporters.patreonTier,
      hasFreeClanPerks: supporters.hasFreeClanPerks,
      /** The clan whose page this Patreon covers for them. */
      clanId: clanLooks.clanId,
    })
    .from(supporters)
    .innerJoin(accounts, eq(accounts.id, supporters.accountId))
    .leftJoin(
      clanLooks,
      and(
        eq(clanLooks.sponsorId, supporters.accountId),
        eq(clanLooks.patreonUserId, supporters.patreonUserId),
      ),
    )
    .where(
      and(
        eq(supporters.patreonUserId, patreonUserId),
        ne(supporters.accountId, accountId),
      ),
    )
    .orderBy(accounts.username);

/** What a player sees about the Patreon on their profile. Null without one. */
export async function getPatreonConnection(
  db: Database,
  accountId: string,
  supporter:
    | Pick<typeof supporters.$inferSelect, "patreonUserId" | "patreonTier">
    | null
    | undefined,
) {
  if (!supporter?.patreonUserId) return null;
  const others = await getOtherProfiles(db, accountId, supporter.patreonUserId);
  return {
    tier: supporter.patreonTier,
    otherProfiles: others.map(({ username }) => username),
  };
}

/** One change to a Patreon's profiles at a time, so the limits always hold. */
const lockPatreon = (tx: Tx, userId: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`patreon:${userId}`}, 0))`,
  );

/** Takes a Patreon off the clan page it covers, which then stops showing. */
const releaseClanPage = (tx: Tx, patreonUserId: string) =>
  tx
    .update(clanLooks)
    .set({ patreonUserId: null, updatedAt: sql`${clanLooks.updatedAt}` })
    .where(eq(clanLooks.patreonUserId, patreonUserId));

async function disconnect(tx: Tx, accountId: string) {
  await tx
    .update(supporters)
    .set({
      patreonUserId: null,
      patreonTier: null,
      // Not used anymore, but only one profile on a Patreon can still have it.
      hasPatreonClanPage: false,
    })
    .where(eq(supporters.accountId, accountId));
  await tx
    .update(clanLooks)
    .set({ patreonUserId: null, updatedAt: sql`${clanLooks.updatedAt}` })
    .where(
      and(
        eq(clanLooks.sponsorId, accountId),
        isNotNull(clanLooks.patreonUserId),
      ),
    );
}

/**
 * Connects a Patreon to a profile. When it already covers as many as it can,
 * nothing changes and those are returned, to choose from. `replace` is that
 * choice. `isNew` is false when it already was connected.
 */
export async function linkPatreon(
  db: Database,
  accountId: string,
  /** Without a tier it takes the one the other profiles have. */
  patreon: { userId: string; tier?: SupportTier | null },
  replace?: string,
): Promise<{ replaceOneOf: string[] | null; isNew: boolean }> {
  return db.transaction(async (tx) => {
    // Their clan before the Patreon, like saving its page does. The other way
    // around they can deadlock.
    await tx
      .select({ id: clans.id })
      .from(clans)
      .where(
        sql`lower(${clans.name}) = (select lower(clan_name) from accounts where id = ${accountId})`,
      )
      .for("update");
    await lockPatreon(tx, patreon.userId);
    let others = await getOtherProfiles(tx, accountId, patreon.userId);
    const tier = patreon.tier === undefined ? others[0]?.tier : patreon.tier;
    // All of them were disconnected meanwhile, so we can't know the tier.
    if (tier === undefined) throw RuneProfilePatreonStateError;

    if (others.length >= MAX_PATREON_PROFILES) {
      const replaced = others.find(({ username }) => username === replace);
      if (!replaced)
        return {
          replaceOneOf: others.map(({ username }) => username),
          isNew: false,
        };
      await disconnect(tx, replaced.accountId);
      others = others.filter((other) => other !== replaced);
    }

    const own = await tx.query.supporters.findFirst({
      where: eq(supporters.accountId, accountId),
      columns: { hasFreeClanPerks: true, patreonUserId: true },
    });
    const isNew = own?.patreonUserId !== patreon.userId;
    // The one from before no longer covers anything for them.
    if (isNew) await disconnect(tx, accountId);
    const link = { patreonUserId: patreon.userId, patreonTier: tier };
    await tx
      .insert(supporters)
      .values({ accountId, ...link })
      .onConflictDoUpdate({ target: supporters.accountId, set: link });

    // A clan page from before comes back, unless the other profile has one.
    // Free clan perks don't need the Patreon for that.
    const [page] = await tx
      .select({ clanId: clanLooks.clanId })
      .from(clanLooks)
      .innerJoin(clans, eq(clans.id, clanLooks.clanId))
      .innerJoin(accounts, eq(accounts.id, clanLooks.sponsorId))
      .where(
        and(
          eq(clanLooks.sponsorId, accountId),
          eq(lower(clans.name), lower(accounts.clanName)),
        ),
      );
    const isTaken = others.some((o) => o.clanId && !o.hasFreeClanPerks);
    if (page && !own?.hasFreeClanPerks && !isTaken) {
      await releaseClanPage(tx, patreon.userId);
      await tx
        .update(clanLooks)
        .set({
          patreonUserId: patreon.userId,
          updatedAt: sql`${clanLooks.updatedAt}`,
        })
        .where(eq(clanLooks.clanId, page.clanId));
    }
    return { replaceOneOf: null, isNew };
  });
}

export const unlinkPatreon = (db: Database, accountId: string) =>
  db.transaction((tx) => disconnect(tx, accountId));

/**
 * The profile whose clan page this Patreon covers, if it's another one and for
 * another clan.
 */
export async function getClanPageElsewhere(
  db: Database | Tx,
  accountId: string,
  patreonUserId: string,
  clanId: number | null,
) {
  const others = await getOtherProfiles(db, accountId, patreonUserId);
  // With free clan perks it keeps its clan page anyway.
  return (
    others.find(
      (o) => o.clanId && o.clanId !== clanId && !o.hasFreeClanPerks,
    ) ?? null
  );
}

/**
 * Frees a Patreon for the page of a clan this profile is about to save. With
 * `move` it may take it from another profile, whose clan page then stops
 * showing.
 */
export async function coverClanPage(
  tx: Tx,
  accountId: string,
  patreonUserId: string,
  move: boolean,
  clanId: number,
) {
  await lockPatreon(tx, patreonUserId);
  if (
    !move &&
    (await getClanPageElsewhere(tx, accountId, patreonUserId, clanId))
  )
    throw RuneProfileClanPageElsewhereError;
  await releaseClanPage(tx, patreonUserId);
}

/** Every connected Patreon, with the tier we think it has. */
export async function getConnectedPatreons(db: Database) {
  const rows = await db
    .selectDistinct({
      userId: supporters.patreonUserId,
      tier: supporters.patreonTier,
    })
    .from(supporters)
    .where(isNotNull(supporters.patreonUserId));
  return rows.map(({ userId, tier }) => ({ userId: userId!, tier }));
}

/**
 * Updates the profiles a Patreon is connected to, if there are any. With `from`,
 * only those that still have that tier.
 */
export async function setPatreonTier(
  db: Database,
  userId: string,
  tier: SupportTier | null,
  options?: { from: SupportTier | null },
) {
  const updated = await db
    .update(supporters)
    .set({ patreonTier: tier })
    .where(
      and(
        eq(supporters.patreonUserId, userId),
        sql`${supporters.patreonTier} is distinct from ${tier}`,
        options &&
          sql`${supporters.patreonTier} is not distinct from ${options.from}`,
      ),
    )
    .returning({ accountId: supporters.accountId });
  return updated.length > 0;
}
