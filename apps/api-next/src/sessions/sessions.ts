import { Context, Duration, Effect, Layer, Option } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { Hex } from "effect/encoding";

import {
  type AccountNotFound,
  type Banned,
  LoginLinkExpired,
  NotLoggedIn,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import * as SessionsSql from "./sessions-sql.ts";

export const SESSION_LIFETIME = Duration.days(7);
const LIFETIMES = { link: Duration.minutes(5), session: SESSION_LIFETIME };

export interface Session {
  readonly accountId: AccountId;
  /** The name that the profile has now. */
  readonly username: string;
  /** Tells sessions apart, but nobody can log in with it. */
  readonly hash: string;
}

/**
 * Logging in to change how a profile looks. The plugin gets a link that works
 * once, which gives a browser a session. We only save hashes, so nobody can log
 * in with what is in the database.
 */
export class Sessions extends Context.Service<
  Sessions,
  {
    /** The token for a link. Any other link of this player stops working. */
    readonly createLink: (
      id: AccountId,
    ) => Effect.Effect<string, AccountNotFound | Banned>;
    /** Trades the token of a link for one of a session. */
    readonly start: (
      link: string,
    ) => Effect.Effect<
      { readonly token: string; readonly accountId: AccountId },
      LoginLinkExpired
    >;
    readonly get: (token: string) => Effect.Effect<Session, NotLoggedIn>;
    readonly end: (token: string) => Effect.Effect<void>;
    readonly removeExpired: Effect.Effect<void>;
  }
>()("runeprofile/Sessions") {
  static readonly layer = Layer.effect(
    Sessions,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* SessionsSql.make;
      const players = yield* Players;
      const digest = yield* Digest.Digest;
      const random = yield* SecureRandom.SecureRandom;

      const hashOf = (token: string) =>
        digest.digestHex(Digest.sha256, new TextEncoder().encode(token));

      const createToken = Effect.fnUntraced(function* (
        kind: keyof typeof LIFETIMES,
        accountId: AccountId,
      ) {
        const token = Hex.encode(yield* random.randomBytes(32));
        yield* queries.save({
          kind,
          accountId,
          hash: yield* hashOf(token),
          seconds: Duration.toSeconds(LIFETIMES[kind]),
        });
        return token;
      });

      const createLink = Effect.fn("Sessions.createLink")(
        (accountId: AccountId) =>
          transaction(
            Effect.gen(function* () {
              // A ban at the same time would miss this link.
              yield* players.lock(accountId);
              yield* queries.removeLinks(accountId);
              return yield* createToken("link", accountId);
            }),
          ),
      );

      const start = Effect.fn("Sessions.start")(function* (link: string) {
        const linkHash = yield* hashOf(link);
        return yield* transaction(
          Effect.gen(function* () {
            const taken = yield* queries.takeLink(linkHash);
            if (Option.isNone(taken)) return yield* new LoginLinkExpired();
            const { accountId } = taken.value;
            const token = yield* createToken("session", accountId);
            return { token, accountId };
          }),
        );
      });

      const get = Effect.fn("Sessions.get")(function* (token: string) {
        const hash = yield* hashOf(token);
        const session = yield* queries.findSession(hash);
        if (Option.isNone(session)) return yield* new NotLoggedIn();
        return { ...session.value, hash };
      });

      const end = Effect.fn("Sessions.end")(function* (token: string) {
        yield* queries.remove(yield* hashOf(token));
      });

      return Sessions.of({
        createLink,
        start,
        get,
        end,
        removeExpired: queries.removeExpired(),
      });
    }),
  );
}
