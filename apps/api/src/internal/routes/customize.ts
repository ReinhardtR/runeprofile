import {
  deleteCookie,
  getCookie,
  getSignedCookie,
  setCookie,
  setSignedCookie,
} from "hono/cookie";
import { z } from "zod";

import { Database, drizzle } from "@runeprofile/db";
import { ClanLinksSchema, CosmeticsSchema } from "@runeprofile/runescape";

import { clanImageSchema } from "~/lib/clan/clan-images";
import { getClanCustomization, saveClanPage } from "~/lib/clan/clan-page";
import {
  addClanStaff,
  claimClan,
  getClanManagement,
  removeClanStaff,
} from "~/lib/clan/clan-staff";
import {
  RuneProfileNotLoggedInError,
  RuneProfilePatreonStateError,
} from "~/lib/errors";
import { newRouter } from "~/lib/helpers";
import { logFields } from "~/lib/logging";
import { purgeOgImage } from "~/lib/og-cache";
import {
  OwnerNewsEnv,
  announceClanClaim,
  announceClanReview,
  announcePatreonConnected,
} from "~/lib/owner-news";
import { STATUS } from "~/lib/status";
import {
  PatreonEnv,
  getAuthorizeUrl,
  getPatreonFromCode,
  requireEnv,
} from "~/lib/supporters/patreon";
import {
  COOKIE,
  Ctx,
  SESSION_COOKIE,
  customizeLimiter,
  requireSession,
  requireShownProfile,
  shownProfile,
} from "~/lib/supporters/session";
import {
  getCustomization,
  linkPatreon,
  saveCosmetics,
  setPatreonTier,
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

const PAGES = { profile: "/customize", clan: "/customize/clan" };

const STATE_COOKIE = "patreon-state";
const STATE_LIFETIME_SECONDS = 15 * 60;

/** Whose Patreon it is, while they choose which profile it leaves. */
const CHOICE_COOKIE = "patreon-choice";
const CHOICE_LIFETIME_SECONDS = 15 * 60;

/** Where Patreon sends people back to. It only accepts the ones we registered. */
function getRedirectUri(c: Ctx) {
  const origin = c.req.header("origin");
  const site = origin && DEV_SITES.includes(origin) ? origin : SITE;
  return `${site}${PAGES.profile}`;
}

/** Shows the new look right away in link previews too. */
async function answerChanged(c: Ctx, db: Database, accountId: string) {
  const customization = await getCustomization(db, accountId);
  c.executionCtx.waitUntil(purgeOgImage(c.env, customization.username));
  return customization;
}

/** Only for paying members, as anyone can connect a free Patreon. */
function announceConnected(
  c: Ctx,
  { username, patreon }: Awaited<ReturnType<typeof getCustomization>>,
) {
  if (!patreon?.tier) return;
  c.executionCtx.waitUntil(
    announcePatreonConnected(c.env as OwnerNewsEnv, username, patreon.tier),
  );
}

const clanPageForm = shownProfile.extend({
  links: z
    .string()
    .transform((value, ctx) => {
      try {
        return JSON.parse(value) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "Not JSON" });
        return z.NEVER;
      }
    })
    .pipe(ClanLinksSchema),
  // A new picture, or nothing to take it off. Left out to keep it.
  logo: clanImageSchema.optional(),
  banner: clanImageSchema.optional(),
  move: z.literal("true").optional(),
});

/** Everything the clan's page in the browser needs. */
async function answerClan(c: Ctx, db: Database, accountId: string) {
  const [customization, management] = await Promise.all([
    getClanCustomization(db, accountId),
    getClanManagement(db, accountId),
  ]);
  return c.json({ ...customization, management }, STATUS.OK);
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
    customizeLimiter,
    validator(
      "json",
      z.object({
        id: accountIdSchema,
        /** The clan's look has its own button in the plugin, and its own page. */
        page: z.enum(["profile", "clan"]).default("profile"),
      }),
    ),
    async (c) => {
      const { id, page } = c.req.valid("json");
      logFields(c, { account_id: id });
      const token = await createLoginLink(drizzle(c.env.HYPERDRIVE), id);
      const isLocal = new URL(c.req.url).hostname === "localhost";
      // After the #, so it never ends up in server logs or a Referer header.
      const url = `${isLocal ? DEV_SITES[0] : SITE}${PAGES[page]}#${token}`;
      return c.json({ url }, STATUS.OK);
    },
  )
  .post(
    "/session",
    customizeLimiter,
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
    customizeLimiter,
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
    customizeLimiter,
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
      // The other profile on this Patreon too, as this is the latest news.
      await setPatreonTier(db, patreon.userId, patreon.tier);
      const { replaceOneOf, isNew } = await linkPatreon(db, accountId, patreon);
      if (replaceOneOf) {
        const expiresAt = Date.now() + CHOICE_LIFETIME_SECONDS * 1000;
        await setSignedCookie(
          c,
          CHOICE_COOKIE,
          // Tied to the session, like the state above.
          [patreon.userId, sessionHash, expiresAt].join("."),
          requireEnv(c.env as PatreonEnv, "PATREON_CLIENT_SECRET"),
          { ...COOKIE, maxAge: CHOICE_LIFETIME_SECONDS },
        );
      }
      logFields(c, {
        account_id: accountId,
        patreon_tier: patreon.tier,
        patreon_full: !!replaceOneOf,
      });
      const customization = await answerChanged(c, db, accountId);
      if (isNew) announceConnected(c, customization);
      return c.json({ customization, replaceOneOf }, STATUS.OK);
    },
  )
  .post(
    "/patreon/replace",
    customizeLimiter,
    validator("json", shownProfile.extend({ replace: z.string() })),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username, replace } = c.req.valid("json");
      const { accountId, sessionHash } = await requireShownProfile(
        c,
        db,
        username,
      );
      const choice = await getSignedCookie(
        c,
        requireEnv(c.env as PatreonEnv, "PATREON_CLIENT_SECRET"),
        CHOICE_COOKIE,
        "host",
      );
      const [userId, choiceSession, expiresAt] = (choice || "").split(".");
      if (
        !userId ||
        choiceSession !== sessionHash ||
        !(Number(expiresAt) > Date.now())
      ) {
        throw RuneProfilePatreonStateError;
      }
      const { replaceOneOf, isNew } = await linkPatreon(
        db,
        accountId,
        { userId },
        replace,
      );
      if (!replaceOneOf) {
        deleteCookie(c, CHOICE_COOKIE, COOKIE);
        c.executionCtx.waitUntil(purgeOgImage(c.env, replace));
      }
      logFields(c, { account_id: accountId, patreon_full: !!replaceOneOf });
      const customization = await answerChanged(c, db, accountId);
      if (isNew) announceConnected(c, customization);
      return c.json({ customization, replaceOneOf }, STATUS.OK);
    },
  )
  .post("/patreon/disconnect", validator("json", shownProfile), async (c) => {
    const db = drizzle(c.env.HYPERDRIVE);
    const { username } = c.req.valid("json");
    const { accountId } = await requireShownProfile(c, db, username);
    await unlinkPatreon(db, accountId);
    return c.json(await answerChanged(c, db, accountId), STATUS.OK);
  })
  .get("/clan", async (c) => {
    const db = drizzle(c.env.HYPERDRIVE);
    const { accountId } = await requireSession(c, db);
    return answerClan(c, db, accountId);
  })
  .post(
    "/clan",
    customizeLimiter,
    validator("form", clanPageForm),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username, move, ...changes } = c.req.valid("form");
      const { accountId } = await requireShownProfile(c, db, username);
      logFields(c, { account_id: accountId });
      const waiting = await saveClanPage(db, c.env.BUCKET, accountId, {
        ...changes,
        move: !!move,
      });
      if (waiting) {
        c.executionCtx.waitUntil(
          announceClanReview(
            c.env as OwnerNewsEnv,
            waiting.clanName,
            waiting.username,
          ),
        );
      }
      return answerClan(c, db, accountId);
    },
  )
  .post(
    "/clan/claim",
    customizeLimiter,
    validator("json", shownProfile),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username } = c.req.valid("json");
      const { accountId } = await requireShownProfile(c, db, username);
      logFields(c, { account_id: accountId });
      const waiting = await claimClan(db, accountId);
      if (waiting) {
        c.executionCtx.waitUntil(
          announceClanClaim(
            c.env as OwnerNewsEnv,
            waiting.clanName,
            waiting.username,
          ),
        );
      }
      return answerClan(c, db, accountId);
    },
  )
  .post(
    "/clan/staff",
    customizeLimiter,
    validator(
      "json",
      shownProfile.extend({
        // Longer than a name in the game, for archived profiles.
        member: z.string().trim().min(1).max(20),
        isStaff: z.boolean(),
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username, member, isStaff } = c.req.valid("json");
      const { accountId } = await requireShownProfile(c, db, username);
      logFields(c, { account_id: accountId });
      const change = isStaff ? addClanStaff : removeClanStaff;
      await change(db, accountId, member);
      return answerClan(c, db, accountId);
    },
  );
