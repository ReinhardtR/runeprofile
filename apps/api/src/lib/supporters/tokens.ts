import { and, eq, gt, lte, sql } from "drizzle-orm";

import { Database, accounts, profileTokens } from "@runeprofile/db";

import { assertNotBanned } from "~/lib/bans/bans";
import {
  RuneProfileAccountNotFoundError,
  RuneProfileLoginLinkExpiredError,
} from "~/lib/errors";

const LINK_LIFETIME = sql`now() + interval '5 minutes'`;
export const SESSION_LIFETIME_SECONDS = 7 * 24 * 60 * 60;
const SESSION_LIFETIME = sql`now() + interval '7 days'`;

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const createToken = () =>
  toHex(crypto.getRandomValues(new Uint8Array(32)));

export async function hashToken(token: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return toHex(new Uint8Array(digest));
}

/** Makes a one-time login for a profile. Replaces any the player didn't use. */
export async function createLoginLink(db: Database, accountId: string) {
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, accountId),
    columns: { id: true },
  });
  if (!account) throw RuneProfileAccountNotFoundError;
  await assertNotBanned(db, accountId);

  const token = createToken();
  const tokenHash = await hashToken(token);
  await db.transaction(async (tx) => {
    await tx
      .delete(profileTokens)
      .where(
        and(
          eq(profileTokens.accountId, accountId),
          eq(profileTokens.kind, "link"),
        ),
      );
    await tx.insert(profileTokens).values({
      tokenHash,
      kind: "link",
      accountId,
      expiresAt: LINK_LIFETIME,
    });
  });
  return token;
}

/** Trades a one-time login for a session. Deleting it is what spends it. */
export async function redeemLoginLink(db: Database, linkToken: string) {
  const linkHash = await hashToken(linkToken);
  const token = createToken();
  const tokenHash = await hashToken(token);
  await db.transaction(async (tx) => {
    const [link] = await tx
      .delete(profileTokens)
      .where(
        and(
          eq(profileTokens.tokenHash, linkHash),
          eq(profileTokens.kind, "link"),
          gt(profileTokens.expiresAt, sql`now()`),
        ),
      )
      .returning({ accountId: profileTokens.accountId });
    if (!link) throw RuneProfileLoginLinkExpiredError;
    await tx.insert(profileTokens).values({
      tokenHash,
      kind: "session",
      accountId: link.accountId,
      expiresAt: SESSION_LIFETIME,
    });
  });
  return token;
}

/** The account a session belongs to, or null when it's over. */
export async function getSessionAccountId(db: Database, tokenHash: string) {
  const session = await db.query.profileTokens.findFirst({
    where: and(
      eq(profileTokens.tokenHash, tokenHash),
      eq(profileTokens.kind, "session"),
      gt(profileTokens.expiresAt, sql`now()`),
    ),
    columns: { accountId: true },
  });
  return session?.accountId ?? null;
}

export async function endSession(db: Database, tokenHash: string) {
  await db.delete(profileTokens).where(eq(profileTokens.tokenHash, tokenHash));
}

export async function deleteExpiredTokens(db: Database) {
  await db
    .delete(profileTokens)
    .where(lte(profileTokens.expiresAt, sql`now()`));
}
