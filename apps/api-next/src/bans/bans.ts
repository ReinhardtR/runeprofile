import { Context, Effect, Layer, Option, Schema } from "effect";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { BanReason } from "@runeprofile/domain/bans";
import {
  isPlaceholderUsername,
  placeholderUsername,
} from "@runeprofile/runescape/usernames";

import { Models } from "../models/models.ts";
import { Names } from "../names/names.ts";
import { Kv } from "../platform/kv.ts";
import * as Transactions from "../platform/transactions.ts";
import * as PlayersSql from "../players/players-sql.ts";
import { Players } from "../players/players.ts";
import { forgetProgress } from "../syncs/progress-cache.ts";
import * as BansSql from "./bans-sql.ts";

/** They got a profile, that nobody looked at. */
export class HasProfile extends Schema.TaggedError<HasProfile>()(
  "HasProfile",
  {},
) {}

interface Ban {
  readonly accountId: AccountId;
  readonly reason: BanReason;
  readonly note?: string | null;
  readonly isAutomatic?: boolean;
  readonly removesProfile: boolean;
  readonly expectsNoProfile?: boolean;
  /** For an account without a profile. */
  readonly username?: string;
}

export class Bans extends Context.Service<
  Bans,
  {
    /**
     * Refuses an account from now on, and takes its profile off the site. When
     * that is kept, it is hidden: without a name, clan and group nothing finds
     * it. The first sync after the ban is lifted brings all of those back.
     *
     * Gives the name that others knew them by.
     */
    readonly ban: (
      ban: Ban,
    ) => Effect.Effect<string, AccountNotFound | HasProfile>;
  }
>()("runeprofile/Bans") {
  static readonly layer = Layer.effect(
    Bans,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* BansSql.make;
      const playersQueries = yield* PlayersSql.make;
      const players = yield* Players;
      const names = yield* Names;
      const models = yield* Models;
      const kv = yield* Kv;

      /** Takes away what others see of them. */
      const hideProfile = Effect.fnUntraced(function* (
        id: AccountId,
        username: string,
      ) {
        const hidden = yield* Effect.sync(placeholderUsername);
        yield* queries.hide({ id, username: hidden });
        yield* queries.removeTokens(id);
        // Last, and before this is saved: when it fails nothing has happened
        // yet. Later the name can be someone else's.
        yield* models.rename(username, hidden).pipe(
          // One of the two files can have moved.
          Effect.tapError(() => Effect.ignore(models.rename(hidden, username))),
          Effect.orDie,
        );
      });

      const ban = Effect.fn("Bans.ban")(function* ({
        accountId,
        reason,
        note = null,
        isAutomatic = false,
        removesProfile,
        expectsNoProfile = false,
        username: given,
      }: Ban) {
        const { shown, name } = yield* transaction(
          Effect.gen(function* () {
            yield* playersQueries.lockId(accountId);
            // Waits for a sync, which would bring the name back otherwise.
            const account = Option.getOrNull(
              yield* playersQueries.lockWithAllTheirs(accountId),
            );
            if (account && expectsNoProfile) return yield* new HasProfile();
            const shown = account?.username ?? null;
            // Someone who waits for their name, or is hidden already, has one
            // that we made up.
            const name =
              account && isPlaceholderUsername(account.username)
                ? (account.pendingUsername ??
                  account.reportedName ??
                  account.username)
                : (shown ?? given);
            if (name === undefined) return yield* new AccountNotFound();
            yield* queries.save({
              accountId,
              username: name,
              reason,
              note,
              isAutomatic,
            });
            yield* queries.forgetRefusal(accountId);
            if (shown !== null) yield* hideProfile(accountId, shown);
            return { shown, name };
          }),
        );

        if (shown === null) return name;
        yield* forgetProgress(kv, accountId);
        if (!isPlaceholderUsername(shown)) yield* names.grantFreed(shown);
        if (removesProfile) yield* players.remove(accountId);
        return shown;
      });

      return Bans.of({ ban });
    }),
  );
}
