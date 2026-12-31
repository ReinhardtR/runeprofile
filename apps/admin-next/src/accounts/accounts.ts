import { Context, Effect, Layer, Option, Struct } from "effect";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import type { MaybeDone } from "../api/maybe-done.ts";
import { type NotDone, notDone } from "../api/not-done.ts";
import type { SearchFor } from "../api/search-for.ts";
import { ApiRpc } from "../platform/api-rpc.ts";
import { ProfileCache } from "../platform/profile-cache.ts";
import { type Account, type Holder, Perk } from "./account.ts";
import * as AccountsSql from "./accounts-sql.ts";

const toAccount = (row: AccountsSql.Row): Account => ({
  ...Struct.omit(row, [...Perk.literals, "pendingUsername", "holder"]),
  perks: Perk.literals.filter((perk) => row[perk]),
  wantedName:
    row.pendingUsername === null
      ? null
      : { name: row.pendingUsername, holder: row.holder },
});

const orNotFound = <A>(found: Effect.Effect<Option.Option<A>>) =>
  Effect.flatMap(
    found,
    Option.match({
      onNone: () => Effect.fail(new AccountNotFound()),
      onSome: Effect.succeed,
    }),
  );

export class Accounts extends Context.Service<
  Accounts,
  {
    /** By a part of the name, or by the start of the id. */
    readonly search: (
      search: SearchFor,
    ) => Effect.Effect<ReadonlyArray<Account>>;
    readonly find: (
      username: string,
    ) => Effect.Effect<Account, AccountNotFound>;
    /** Whether the next sync sends everything again. */
    readonly setResync: (change: {
      readonly accountId: AccountId;
      readonly isQueued: boolean;
    }) => Effect.Effect<void, AccountNotFound>;
    readonly setPerk: (change: {
      readonly accountId: AccountId;
      readonly perk: Perk;
      readonly isGranted: boolean;
    }) => Effect.Effect<void, AccountNotFound>;
    readonly giveName: (grant: {
      readonly accountId: AccountId;
      readonly username: string;
      readonly wantedName: {
        readonly name: string;
        readonly holder: Pick<Holder, "username" | "updatedAt"> | null;
      };
      readonly onlyIfFree: boolean;
    }) => Effect.Effect<void, NotDone | MaybeDone>;
    readonly clearName: (claim: {
      readonly accountId: AccountId;
      readonly name: string;
    }) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/Accounts") {
  static readonly layer = Layer.effect(
    Accounts,
    Effect.gen(function* () {
      const queries = yield* AccountsSql.make;
      const apiRpc = yield* ApiRpc;
      const profileCache = yield* ProfileCache;

      const changed = notDone(
        "Something about this name changed since you looked. Nothing was done.",
      );

      return Accounts.of({
        search: Effect.fn("Accounts.search")(function* ({ limit, term }) {
          const trimmed = term.trim();
          if (trimmed === "") return [];
          return (yield* queries.search({ limit, term: trimmed })).map(
            toAccount,
          );
        }),

        find: Effect.fn("Accounts.find")(function* (username) {
          return toAccount(yield* orNotFound(queries.find(username)));
        }),

        setResync: Effect.fn("Accounts.setResync")(function* (change) {
          yield* orNotFound(queries.setResync(change));
          yield* profileCache.forget(change.accountId);
        }),

        setPerk: Effect.fn("Accounts.setPerk")(function* (change) {
          yield* orNotFound(queries.setPerk(change));
        }),

        giveName: Effect.fn("Accounts.giveName")(function* ({
          accountId,
          username,
          wantedName: { name, holder: seen },
          onlyIfFree,
        }) {
          const holder =
            seen &&
            (yield* queries.findHolder(seen).pipe(
              Effect.flatMap(Effect.fromOption),
              Effect.mapError(() => changed),
            ));
          if (onlyIfFree && holder?.isStale === false) {
            return yield* notDone(
              `${holder.username} may still play with this name. Nothing was done.`,
            );
          }
          // It looks again that nothing changed while it gives the name.
          yield* apiRpc.giveName({
            accountId,
            username,
            pendingUsername: name,
            holder: holder && Struct.pick(holder, ["id", "updatedAt"]),
          });
        }),

        clearName: Effect.fn("Accounts.clearName")(function* (claim) {
          const cleared = yield* queries.clearName(claim);
          if (Option.isNone(cleared)) return yield* changed;
        }),
      });
    }),
  );
}
