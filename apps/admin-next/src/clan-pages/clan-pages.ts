import { Context, Effect, Layer, Option, Predicate } from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";

import { type NotDone, notDone } from "../api/not-done.ts";
import { Env } from "../platform/env.ts";
import { transaction } from "../platform/transaction.ts";
import type { SeenPage, SentPage } from "./clan-pages-api.ts";
import * as ClanPagesSql from "./clan-pages-sql.ts";

export class ClanPages extends Context.Service<
  ClanPages,
  {
    readonly list: Effect.Effect<ReadonlyArray<SentPage>>;
    /** Only the version that the admin saw. */
    readonly approve: (seen: SeenPage) => Effect.Effect<void, NotDone>;
    /** That version too: a newer one has images that nobody looked at. */
    readonly block: (seen: SeenPage) => Effect.Effect<void, NotDone>;
    readonly unblock: (accountId: AccountId) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/ClanPages") {
  static readonly layer = Layer.effect(
    ClanPages,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { BUCKET } = yield* Env;
      const queries = yield* ClanPagesSql.make;

      /** Nothing points to them anymore, so it is fine when this fails. */
      const removeImages = Effect.fnUntraced(function* (
        names: ReadonlyArray<string | null>,
      ) {
        const keys = names
          .filter(Predicate.isNotNull)
          .map((name) => `clan-images/${name}`);
        if (keys.length === 0) return;
        yield* Effect.tryPromise(() => BUCKET.delete(keys)).pipe(
          Effect.ignore({ log: "Error", message: "Clan images not removed" }),
        );
      });

      return ClanPages.of({
        list: queries.list().pipe(Effect.withSpan("ClanPages.list")),

        approve: Effect.fn("ClanPages.approve")(function* (seen) {
          yield* queries.lockClan(seen.clanName);
          yield* queries.withdrawOthers(seen);
          const approved = yield* queries.approve(seen);
          if (Option.isNone(approved)) {
            return yield* notDone(
              "This page changed since you looked. Nothing was approved.",
            );
          }
        }, transaction(sql)),

        block: Effect.fn("ClanPages.block")(function* (seen) {
          const images = yield* Effect.gen(function* () {
            const found = yield* queries.lockImages(seen);
            if (Option.isNone(found)) {
              return yield* notDone(
                "This page changed since you looked. Nothing was done.",
              );
            }
            yield* queries.block(seen.accountId);
            return found.value;
          }).pipe(transaction(sql));
          yield* removeImages([images.logo, images.banner]);
        }),

        unblock: Effect.fn("ClanPages.unblock")(function* (accountId) {
          const unblocked = yield* queries.unblock(accountId);
          if (Option.isNone(unblocked)) {
            return yield* notDone("This page isn't blocked.");
          }
        }),
      });
    }),
  );
}
