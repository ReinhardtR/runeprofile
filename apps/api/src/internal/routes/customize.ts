import { eq } from "drizzle-orm";
import { Context } from "hono";
import { rateLimiter } from "hono-rate-limiter";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";

import { Database, accounts, drizzle } from "@runeprofile/db";
import { CosmeticsSchema } from "@runeprofile/runescape";

import {
  RuneProfileNotLoggedInError,
  RuneProfileOtherProfileError,
  RuneProfilePatreonStateError,
} from "~/lib/errors";
import { newRouter } from "~/lib/helpers";
import { logFields } from "~/lib/logging";
import { purgeOgImage } from "~/lib/og-cache";
import { STATUS } from "~/lib/status";
import {
  PatreonEnv,
  getAuthorizeUrl,
  getPatreonFromCode,
} from "~/lib/supporters/patreon";
import {
  getCustomization,
  linkPatreon,
  saveCosmetics,
  unlinkPatreon,
} from "~/lib/supporters/supporters";
import {
  SESSION_LIFETIME_SECONDS,
  createLoginLink,
  createToken,
  endSession,
  getSessionAccountId,
  hashToken,
  redeemLoginLink,
} from "~/lib/supporters/tokens";
import { accountIdSchema, validator } from "~/lib/validation";

const SITE = "https://runeprofile.com";
const DEV_SITES = ["http://localhost:3001", "http://localhost:3002"];

const SESSION_COOKIE = "session";
const STATE_COOKIE = "patreon-state";
const STATE_LIFETIME_SECONDS = 15 * 60;

/**
 * Not readable by scripts, https only, and never sent along with a request that
 * another site started. That last one is the protection against CSRF.
 */
const COOKIE = {
  prefix: "host",
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "Strict",
} as const;

type Ctx = Context<{ Bindings: Env }>;

const limiter = rateLimiter<{ Bindings: Env }>({
  binding: (c) => c.env.CUSTOMIZE_RATE_LIMIT,
  keyGenerator: (c) => c.req.header("cf-connecting-ip") ?? "",
  message: { code: "RateLimitExceeded", message: "Too many requests" },
  statusCode: 429,
});

/** The one profile this browser may change. */
async function requireSession(c: Ctx, db: Database) {
  const token = getCookie(c, SESSION_COOKIE, "host");
  if (!token) throw RuneProfileNotLoggedInError;
  const sessionHash = await hashToken(token);
  const accountId = await getSessionAccountId(db, sessionHash);
  if (!accountId) throw RuneProfileNotLoggedInError;
  return { accountId, sessionHash };
}

const shownProfile = z.object({ username: z.string() });

/**
 * For changes. Every tab shares the login, so a tab that still shows another
 * profile must not change this one, or connect someone's Patreon to it.
 */
async function requireShownProfile(c: Ctx, db: Database, username: string) {
  const session = await requireSession(c, db);
  const account = await db.query.accounts.findFirst({
    where: eq(accounts.id, session.accountId),
    columns: { username: true },
  });
  if (account?.username !== username) throw RuneProfileOtherProfileError;
  return session;
}

/** Where Patreon sends people back to. It only accepts the ones we registered. */
function getRedirectUri(c: Ctx) {
  const origin = c.req.header("origin");
  const site = origin && DEV_SITES.includes(origin) ? origin : SITE;
  return `${site}/customize`;
}

/** Shows the new look right away in link previews too. */
async function answerChanged(c: Ctx, db: Database, accountId: string) {
  const customization = await getCustomization(db, accountId);
  c.executionCtx.waitUntil(purgeOgImage(c.env, customization.username));
  return customization;
}

/**
 * Changing how a profile looks. The plugin knows the account id, which is the
 * proof of ownership, and trades it for a one-time link. The website never sees
 * the id: it only gets a session that can change this one profile's look.
 */
export const customizeRouter = newRouter()
  .use(async (c, next) => {
    await next();
    c.res.headers.set("Cache-Control", "no-store");
  })
  .post(
    "/link",
    limiter,
    validator("json", z.object({ id: accountIdSchema })),
    async (c) => {
      const { id } = c.req.valid("json");
      logFields(c, { account_id: id });
      const token = await createLoginLink(drizzle(c.env.HYPERDRIVE), id);
      const isLocal = new URL(c.req.url).hostname === "localhost";
      // After the #, so it never ends up in server logs or a Referer header.
      const url = `${isLocal ? DEV_SITES[0] : SITE}/customize#${token}`;
      return c.json({ url }, STATUS.OK);
    },
  )
  .post(
    "/session",
    limiter,
    validator("json", z.object({ token: z.string().length(64) })),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const token = await redeemLoginLink(db, c.req.valid("json").token);
      setCookie(c, SESSION_COOKIE, token, {
        ...COOKIE,
        maxAge: SESSION_LIFETIME_SECONDS,
      });
      const accountId = await getSessionAccountId(db, await hashToken(token));
      if (!accountId) throw RuneProfileNotLoggedInError;
      return c.json(await getCustomization(db, accountId), STATUS.OK);
    },
  )
  .get("/session", async (c) => {
    const db = drizzle(c.env.HYPERDRIVE);
    const { accountId } = await requireSession(c, db);
    return c.json(await getCustomization(db, accountId), STATUS.OK);
  })
  .post("/logout", async (c) => {
    const token = getCookie(c, SESSION_COOKIE, "host");
    if (token) {
      await endSession(drizzle(c.env.HYPERDRIVE), await hashToken(token));
    }
    deleteCookie(c, SESSION_COOKIE, COOKIE);
    return c.json({ message: "Logged out" }, STATUS.OK);
  })
  .post(
    "/look",
    validator("json", shownProfile.extend({ look: CosmeticsSchema })),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username, look } = c.req.valid("json");
      const { accountId } = await requireShownProfile(c, db, username);
      await saveCosmetics(db, accountId, look);
      return c.json(await answerChanged(c, db, accountId), STATUS.OK);
    },
  )
  .post(
    "/patreon/start",
    limiter,
    validator("json", shownProfile),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username } = c.req.valid("json");
      const { sessionHash } = await requireShownProfile(c, db, username);
      const state = createToken();
      const url = getAuthorizeUrl(c.env as PatreonEnv, {
        state,
        redirectUri: getRedirectUri(c),
      });
      // Tied to the session too, so logging in to another profile halfway can't
      // connect Patreon to a profile the player didn't confirm.
      setCookie(c, STATE_COOKIE, `${state}.${sessionHash}`, {
        ...COOKIE,
        maxAge: STATE_LIFETIME_SECONDS,
      });
      return c.json({ url }, STATUS.OK);
    },
  )
  .post(
    "/patreon/finish",
    limiter,
    validator(
      "json",
      z.object({ code: z.string().min(1).max(500), state: z.string() }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { accountId, sessionHash } = await requireSession(c, db);
      const { code, state } = c.req.valid("json");
      const expected = getCookie(c, STATE_COOKIE, "host");
      deleteCookie(c, STATE_COOKIE, COOKIE);
      if (!expected || expected !== `${state}.${sessionHash}`) {
        throw RuneProfilePatreonStateError;
      }
      const patreon = await getPatreonFromCode(c.env as PatreonEnv, {
        code,
        redirectUri: getRedirectUri(c),
      });
      await linkPatreon(db, accountId, patreon);
      logFields(c, { account_id: accountId, patreon_tier: patreon.tier });
      return c.json(await answerChanged(c, db, accountId), STATUS.OK);
    },
  )
  .post("/patreon/disconnect", validator("json", shownProfile), async (c) => {
    const db = drizzle(c.env.HYPERDRIVE);
    const { username } = c.req.valid("json");
    const { accountId } = await requireShownProfile(c, db, username);
    await unlinkPatreon(db, accountId);
    return c.json(await answerChanged(c, db, accountId), STATUS.OK);
  });
