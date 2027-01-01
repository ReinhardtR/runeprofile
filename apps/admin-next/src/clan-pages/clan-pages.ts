import { Context, Effect, Layer, Option, Predicate } from "effect";
import { SqlClient } from "effect/sql";

import { type NotDone, notDone } from "../api/not-done.ts";
import { Env } from "../platform/env.ts";
import { transaction } from "../platform/transaction.ts";
import type { SeenPage, SentPage } from "./clan-pages-api.ts";
import * as ClanPagesSql from "./clan-pages-sql.ts";

interface Images {
  readonly logo: string | null;
  readonly banner: string | null;
}

/** Each does something to the version that the admin saw, or nothing. */
export class ClanPages extends Context.Service<
  ClanPages,
  {
    readonly list: Effect.Effect<ReadonlyArray<SentPage>>;
    /** A change takes the place of what shows. */
    readonly approve: (seen: SeenPage) => Effect.Effect<void, NotDone>;
    /** Turns a change down, or takes the page down with any change to it. */
    readonly block: (seen: SeenPage) => Effect.Effect<void, NotDone>;
    /** Blocking it left nothing on it, so the clan starts over. */
    readonly unblock: (seen: SeenPage) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/ClanPages") {
  static readonly layer = Layer.effect(
    ClanPages,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { BUCKET } = yield* Env;
      const queries = yield* ClanPagesSql.make;

      /** Nobody sees them anymore, so it is fine when this fails. */
      const removeUnused = (images: ReadonlyArray<Images>) =>
        Effect.gen(function* () {
          const names = images
            .flatMap(({ banner, logo }) => [logo, banner])
            .filter(Predicate.isNotNull);
          const unused = yield* queries.findUnused(names);
          if (unused.length === 0) return;
          const keys = unused.map(({ image }) => `clan-images/${image}`);
          yield* Effect.tryPromise(() => BUCKET.delete(keys));
        }).pipe(
          Effect.ignoreCause({
            log: "Error",
            message: "Clan images not removed",
          }),
        );

      const decide = (
        seen: SeenPage,
        statuses: ReadonlyArray<SeenPage["status"]>,
        /** Says what was on it, and isn't anymore. */
        work: (page: {
          readonly isChange: boolean;
        }) => Effect.Effect<ReadonlyArray<Images>>,
      ) =>
        Effect.gen(function* () {
          yield* queries.lockClan(seen.clanId);
          const page = yield* queries.findSeen(seen);
          if (Option.isNone(page) || !statuses.includes(seen.status)) {
            return yield* notDone(
              "This page changed since you looked. Nothing was done.",
            );
          }
          return yield* work(page.value);
        }).pipe(transaction(sql), Effect.flatMap(removeUnused));

      return ClanPages.of({
        list: queries.list().pipe(Effect.withSpan("ClanPages.list")),

        approve: Effect.fn("ClanPages.approve")((seen) =>
          decide(seen, ["pending"], () =>
            Effect.tap(queries.removeOthers(seen), queries.approve(seen.id)),
          ),
        ),

        block: Effect.fn("ClanPages.block")((seen) =>
          decide(seen, ["pending", "approved"], ({ isChange }) =>
            isChange
              ? queries.remove(seen.id)
              : Effect.zipWith(
                  queries.removeOthers(seen),
                  queries.block(seen.id),
                  (changes, page) => [...changes, ...page],
                ),
          ),
        ),

        unblock: Effect.fn("ClanPages.unblock")((seen) =>
          decide(seen, ["blocked"], () =>
            Effect.tap(
              queries.remove(seen.id),
              queries.removePayer(seen.clanId),
            ),
          ),
        ),
      });
    }),
  );
}
