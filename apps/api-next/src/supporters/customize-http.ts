import { Duration, Effect } from "effect";
import { Mac, SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { ClanPageForm } from "@runeprofile/contract/site/customize";
import {
  NotLoggedIn,
  OtherProfile,
  PatreonStateMismatch,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import { ClanClaims } from "../clans/clan-claims.ts";
import { ClanPages } from "../clans/clan-pages.ts";
import { ClanStaff } from "../clans/clan-staff.ts";
import { ClanSyncs } from "../clans/clan-syncs.ts";
import { readForm } from "../platform/forms.ts";
import { addAccountToLog, addToLog } from "../platform/request-log.ts";
import { SITE } from "../platform/site.ts";
import { SESSION_LIFETIME, Sessions } from "../sessions/sessions.ts";
import { Api } from "../site/api.ts";
import { DEV_SITE, PAGES, loginLinkTo } from "./login-links.ts";
import { Patreon } from "./patreon.ts";
import { REPLACE_TOKEN_LIFETIME, ReplaceTokens } from "./replace-tokens.ts";
import { Supporters } from "./supporters.ts";

/** Patreon only sends people back to the ones that we registered. */
const DEV_SITES = new Set([DEV_SITE, "http://localhost:3002"]);

const redirectUriOf = ({ headers }: HttpServerRequest.HttpServerRequest) => {
  const { origin = "" } = headers;
  return `${DEV_SITES.has(origin) ? origin : SITE}${PAGES.profile}`;
};

const COOKIES = {
  session: { name: "__Host-session", lifetime: SESSION_LIFETIME },
  /** What Patreon has to send back, so nobody else can finish for them. */
  state: { name: "__Host-patreon-state", lifetime: Duration.minutes(15) },
  /** Whose Patreon it is, while they choose which profile it leaves. */
  replaceToken: {
    name: "__Host-patreon-choice",
    lifetime: REPLACE_TOKEN_LIFETIME,
  },
};
type Cookie = (typeof COOKIES)[keyof typeof COOKIES];

const readCookie = ({ name }: Cookie) =>
  HttpServerRequest.HttpServerRequest.useSync(
    ({ cookies }) => cookies[name] ?? "",
  );

/**
 * Not readable by scripts, and never sent along with a request that another
 * site started. That last one is what protects against those.
 */
const setCookie = ({ name, lifetime }: Cookie, value: string) =>
  HttpEffect.appendPreResponseHandler((_, response) =>
    Effect.orDie(
      HttpServerResponse.setCookie(response, name, value, {
        maxAge: value === "" ? 0 : lifetime,
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "strict",
      }),
    ),
  );
const removeCookie = (cookie: Cookie) => setCookie(cookie, "");

const isEqual = (a: string, b: string) => {
  const encoder = new TextEncoder();
  return Mac.timingSafeEqual(encoder.encode(a), encoder.encode(b));
};

export const CustomizeHttp = HttpApiBuilder.group(
  Api,
  "customize",
  Effect.fnUntraced(function* (handlers) {
    const sessions = yield* Sessions;
    const supporters = yield* Supporters;
    const clanPages = yield* ClanPages;
    const clanClaims = yield* ClanClaims;
    const clanStaff = yield* ClanStaff;
    const clanSyncs = yield* ClanSyncs;
    const patreon = yield* Patreon;
    const replaceTokens = yield* ReplaceTokens;
    const random = yield* SecureRandom.SecureRandom;

    /** The one profile that this browser may change. */
    const findSession = Effect.gen(function* () {
      const token = yield* readCookie(COOKIES.session);
      if (token === "") return yield* new NotLoggedIn();
      return yield* Effect.tap(sessions.get(token), ({ accountId }) =>
        addAccountToLog(accountId),
      );
    });

    /** For changes, by a tab that says which profile it shows. */
    const findSessionFor = Effect.fnUntraced(function* (username: string) {
      const session = yield* findSession;
      if (session.username !== username) return yield* new OtherProfile();
      return session;
    });

    const showClan = Effect.fnUntraced(function* (id: AccountId) {
      const customization = yield* clanPages.customization(id);
      const management = yield* clanStaff.management(id);
      return { ...customization, management };
    });

    const decideOnSync = (decide: "confirm" | "dismiss" | "undo") =>
      Effect.fnUntraced(function* ({
        payload: { username, id },
      }: {
        readonly payload: { readonly username: string; readonly id: number };
      }) {
        const { accountId } = yield* findSessionFor(username);
        yield* clanSyncs[decide](accountId, id);
        return yield* clanSyncs.overview(accountId);
      });

    return handlers.handleAll({
      link: Effect.fnUntraced(function* ({ payload: { id, page }, request }) {
        yield* addAccountToLog(id);
        const token = yield* sessions.createLink(id);
        return { url: loginLinkTo(page, token, request) };
      }),

      logIn: Effect.fnUntraced(function* ({ payload }) {
        const { token, accountId } = yield* sessions.start(payload.token);
        yield* addAccountToLog(accountId);
        yield* setCookie(COOKIES.session, token);
        return yield* supporters.customization(accountId);
      }),

      get: () =>
        findSession.pipe(
          Effect.flatMap(({ accountId }) =>
            supporters.customization(accountId),
          ),
          Effect.catchTag(["NotLoggedIn", "AccountNotFound"], () =>
            Effect.succeed(null),
          ),
        ),

      logOut: Effect.fnUntraced(function* () {
        const token = yield* readCookie(COOKIES.session);
        if (token !== "") yield* sessions.end(token);
        yield* removeCookie(COOKIES.session);
      }),

      saveLook: Effect.fnUntraced(function* ({ payload: { username, look } }) {
        const { accountId } = yield* findSessionFor(username);
        return yield* supporters.saveLook(accountId, look);
      }),

      startPatreon: Effect.fnUntraced(function* ({
        payload: { username },
        request,
      }) {
        const { hash } = yield* findSessionFor(username);
        const state = Hex.encode(yield* random.randomBytes(32));
        const url = yield* patreon.loginUrl({
          state,
          redirectUri: redirectUriOf(request),
        });
        // With the session, or someone who logs in to another profile halfway
        // would connect their Patreon to that one.
        yield* setCookie(COOKIES.state, `${state}.${hash}`);
        return { url };
      }),

      finishPatreon: Effect.fnUntraced(function* ({
        payload: { code, state },
        request,
      }) {
        const { accountId, hash } = yield* findSession;
        const expected = yield* readCookie(COOKIES.state);
        yield* removeCookie(COOKIES.state);
        if (!isEqual(expected, `${state}.${hash}`)) {
          return yield* new PatreonStateMismatch();
        }
        const patron = yield* patreon.exchangeCode({
          code,
          redirectUri: redirectUriOf(request),
        });
        const connected = yield* supporters.connect(accountId, patron);
        const isFull = connected.replaceOneOf !== null;
        if (isFull) {
          const { userId } = patron;
          yield* setCookie(
            COOKIES.replaceToken,
            yield* replaceTokens.create({ userId, sessionHash: hash }),
          );
        }
        yield* addToLog({
          patreon_tier: patron.tier,
          patreon_full: isFull,
        });
        return connected;
      }),

      replacePatreon: Effect.fnUntraced(function* ({
        payload: { username, replace },
      }) {
        const { accountId, hash } = yield* findSessionFor(username);
        const userId = yield* replaceTokens.read(
          yield* readCookie(COOKIES.replaceToken),
          hash,
        );
        const connected = yield* supporters.replace(accountId, userId, replace);
        const isFull = connected.replaceOneOf !== null;
        if (!isFull) yield* removeCookie(COOKIES.replaceToken);
        yield* addToLog({ patreon_full: isFull });
        return connected;
      }),

      disconnectPatreon: Effect.fnUntraced(function* ({
        payload: { username },
      }) {
        const { accountId } = yield* findSessionFor(username);
        return yield* supporters.disconnect(accountId);
      }),

      getClan: Effect.fnUntraced(function* () {
        const { accountId } = yield* findSession;
        return yield* showClan(accountId);
      }),

      saveClan: Effect.fnUntraced(function* ({ payload }) {
        const { username, move, ...changes } = yield* readForm(
          payload,
          ClanPageForm,
        );
        const { accountId } = yield* findSessionFor(username);
        yield* clanPages.save(accountId, {
          ...changes,
          moves: move !== undefined,
        });
        return yield* showClan(accountId);
      }),

      claimClan: Effect.fnUntraced(function* ({ payload: { username } }) {
        const { accountId } = yield* findSessionFor(username);
        yield* clanClaims.claim(accountId);
        return yield* showClan(accountId);
      }),

      setClanStaff: Effect.fnUntraced(function* ({
        payload: { username, member, isStaff },
      }) {
        const { accountId } = yield* findSessionFor(username);
        yield* clanStaff[isStaff ? "add" : "remove"](accountId, member);
        return yield* showClan(accountId);
      }),

      getClanSyncs: Effect.fnUntraced(function* () {
        const { accountId } = yield* findSession;
        return yield* clanSyncs.overview(accountId);
      }),
      confirmClanSync: decideOnSync("confirm"),
      dismissClanSync: decideOnSync("dismiss"),
      undoClanSync: decideOnSync("undo"),
    });
  }),
);
