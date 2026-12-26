import { and, eq, isNotNull, ne, sql } from "drizzle-orm";

import { Database, accounts, supporters } from "@runeprofile/db";
import {
  Cosmetics,
  SupportTier,
  SupporterBadge,
  parseStoredCosmetics,
} from "@runeprofile/runescape";

import {
  RuneProfileAccountNotFoundError,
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
    patreon: supporter?.patreonUserId ? { tier: supporter.patreonTier } : null,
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

/** Connects a Patreon to a profile, taking it off the one it was on before. */
export async function linkPatreon(
  db: Database,
  accountId: string,
  patreon: { userId: string; tier: SupportTier | null },
) {
  const link = { patreonUserId: patreon.userId, patreonTier: patreon.tier };
  await db.transaction(async (tx) => {
    await tx
      .update(supporters)
      .set({ patreonUserId: null, patreonTier: null })
      .where(
        and(
          eq(supporters.patreonUserId, patreon.userId),
          ne(supporters.accountId, accountId),
        ),
      );
    await tx
      .insert(supporters)
      .values({ accountId, ...link })
      .onConflictDoUpdate({ target: supporters.accountId, set: link });
  });
}

export async function unlinkPatreon(db: Database, accountId: string) {
  await db
    .update(supporters)
    .set({ patreonUserId: null, patreonTier: null })
    .where(eq(supporters.accountId, accountId));
}

/** Every connected Patreon, with the tier we think it has. */
export async function getConnectedPatreons(db: Database) {
  const rows = await db
    .select({ userId: supporters.patreonUserId, tier: supporters.patreonTier })
    .from(supporters)
    .where(isNotNull(supporters.patreonUserId));
  return rows.map(({ userId, tier }) => ({ userId: userId!, tier }));
}

/**
 * Updates the profile a Patreon is connected to, if there is one. With `from`,
 * only when it still has that tier.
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
