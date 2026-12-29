import { eq } from "drizzle-orm";
import { Context } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { getCookie } from "hono/cookie";
import { z } from "zod";

import { Database, accounts } from "@runeprofile/db";

import {
  RuneProfileNotLoggedInError,
  RuneProfileOtherProfileError,
} from "~/lib/errors";
import { getSessionAccountId, hashToken } from "~/lib/supporters/tokens";

export const SESSION_COOKIE = "session";

/**
 * Not readable by scripts, https only, and never sent along with a request that
 * another site started. That last one is the protection against CSRF.
 */
export const COOKIE = {
  prefix: "host",
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "Strict",
} as const;

export type Ctx = Context<{ Bindings: Env }>;

export const customizeLimiter = rateLimiter<{ Bindings: Env }>({
  binding: (c) => c.env.CUSTOMIZE_RATE_LIMIT,
  keyGenerator: (c) => c.req.header("cf-connecting-ip") ?? "",
  message: { code: "RateLimitExceeded", message: "Too many requests" },
  statusCode: 429,
});

/** The one profile this browser may change. */
export async function requireSession(c: Ctx, db: Database) {
  const token = getCookie(c, SESSION_COOKIE, "host");
  if (!token) throw RuneProfileNotLoggedInError;
  const sessionHash = await hashToken(token);
  const accountId = await getSessionAccountId(db, sessionHash);
  if (!accountId) throw RuneProfileNotLoggedInError;
  return { accountId, sessionHash };
}

export const shownProfile = z.object({ username: z.string() });

/**
 * For changes. Every tab shares the login, so a tab that still shows another
 * profile must not change this one, or connect someone's Patreon to it.
 */
export async function requireShownProfile(
  c: Ctx,
  db: Database,
  username: string,
) {
  const session = await requireSession(c, db);
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, session.accountId),
    columns: { username: true },
  });
  if (account?.username !== username) throw RuneProfileOtherProfileError;
  return session;
}
