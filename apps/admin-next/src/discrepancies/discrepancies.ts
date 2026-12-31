import {
  Array,
  Context,
  Effect,
  Function,
  Layer,
  Option,
  Order,
  Schema,
} from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";

import * as ActivitiesSql from "../activities/activities-sql.ts";
import { type NotDone, notDone } from "../api/not-done.ts";
import * as ItemsSql from "../items/items-sql.ts";
import { Env } from "../platform/env.ts";
import { ProfileCache } from "../platform/profile-cache.ts";
import { transaction } from "../platform/transaction.ts";
import {
  Discrepancy,
  type DiscrepancyDetails,
  type Reconciled,
} from "./discrepancies-api.ts";
import * as DiscrepanciesSql from "./discrepancies-sql.ts";
import { isFalseActivity } from "./is-false-activity.ts";

const PREFIX = "item-discrepancy:";
const MAX_LISTED = 100;

const Stored = Schema.fromJsonString(Discrepancy);

const newestFirst = Order.mapInput(
  Order.flip(Order.String),
  ({ detectedAt }: Discrepancy) => detectedAt,
);

interface Seen {
  readonly accountId: AccountId;
  readonly detectedAt: string;
}

export class Discrepancies extends Context.Service<
  Discrepancies,
  {
    readonly list: Effect.Effect<ReadonlyArray<Discrepancy>>;
    readonly find: (
      accountId: AccountId,
    ) => Effect.Effect<DiscrepancyDetails | null>;
    readonly reconcile: (seen: Seen) => Effect.Effect<Reconciled, NotDone>;
    /** Whatever the plugin said, and what we said about them. */
    readonly removeItems: (
      selection: Seen & { readonly itemIds: ReadonlyArray<number> },
    ) => Effect.Effect<Reconciled, NotDone>;
    readonly dismiss: (seen: Seen) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/Discrepancies") {
  static readonly layer = Layer.effect(
    Discrepancies,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { KV } = yield* Env;
      const queries = yield* DiscrepanciesSql.make;
      const itemsQueries = yield* ItemsSql.make;
      const activitiesQueries = yield* ActivitiesSql.make;
      const profileCache = yield* ProfileCache;

      const read = Effect.fnUntraced(function* (key: string) {
        const saved = yield* Effect.promise(() => KV.get(key));
        if (saved === null) return Option.none();
        return yield* Schema.decodeEffect(Stored)(saved).pipe(
          Effect.tapCause((cause) =>
            Effect.logError("A discrepancy can't be read", cause),
          ),
          Effect.option,
        );
      });

      const findSeen = Effect.fnUntraced(function* ({
        accountId,
        detectedAt,
      }: Seen) {
        const found = yield* read(PREFIX + accountId);
        return yield* found.pipe(
          Option.filter((latest) => latest.detectedAt === detectedAt),
          Effect.fromOption,
          Effect.mapError(() =>
            notDone(
              "They synced again or this was handled already. Nothing was done.",
            ),
          ),
        );
      });

      /** What is left of it, unless a sync saved another one meanwhile. */
      const save = Effect.fnUntraced(function* (
        seen: Seen,
        items: Discrepancy["items"],
      ) {
        const latest = yield* Effect.option(findSeen(seen));
        if (Option.isNone(latest)) return;
        const key = PREFIX + seen.accountId;
        yield* Effect.promise(() =>
          items.length === 0
            ? KV.delete(key)
            : KV.put(key, JSON.stringify({ ...latest.value, items })),
        );
      });

      /** In one transaction, after waiting for a sync that is going on. */
      const change = Effect.fnUntraced(function* (
        accountId: AccountId,
        items: Discrepancy["items"],
        isFalse: (activity: DiscrepanciesSql.ItemActivity) => boolean,
      ) {
        const removed = items.filter((item) => item.realQuantity === 0);
        const changed = items.filter((item) => item.realQuantity > 0);
        const falseActivities = yield* Effect.gen(function* () {
          yield* itemsQueries.lock(accountId);
          const activities = (yield* queries.listItemActivities({
            accountId,
            itemIds: items.map(({ itemId }) => itemId),
          })).filter(isFalse);
          yield* itemsQueries.remove({
            accountId,
            itemIds: removed.map(({ itemId }) => itemId),
          });
          yield* itemsQueries.setQuantities({
            accountId,
            itemIds: changed.map(({ itemId }) => itemId),
            quantities: changed.map(({ realQuantity }) => realQuantity),
          });
          yield* activitiesQueries.remove({
            accountId,
            activityIds: activities.map(({ id }) => id),
          });
          return activities;
        }).pipe(transaction(sql));
        yield* profileCache.forget(accountId);
        return {
          itemsRemoved: removed.length,
          itemsChanged: changed.length,
          activitiesRemoved: falseActivities.length,
        };
      });

      return Discrepancies.of({
        list: Effect.gen(function* () {
          const { keys } = yield* Effect.promise(() =>
            KV.list({ prefix: PREFIX, limit: MAX_LISTED }),
          );
          const found = yield* Effect.forEach(keys, ({ name }) => read(name), {
            concurrency: 6,
          });
          return Array.sort(Array.getSomes(found), newestFirst);
        }).pipe(Effect.withSpan("Discrepancies.list")),

        find: Effect.fn("Discrepancies.find")(function* (accountId) {
          const found = yield* read(PREFIX + accountId);
          if (Option.isNone(found)) return null;
          const discrepancy = found.value;
          const activities = yield* queries.listItemActivities({
            accountId,
            itemIds: discrepancy.items.map(({ itemId }) => itemId),
          });
          const { hasAccount } = yield* queries.hasAccount(accountId);
          return {
            ...discrepancy,
            hasAccount,
            items: discrepancy.items.map((item) => ({
              ...item,
              announcedAt:
                item.realQuantity > 0
                  ? null
                  : (activities.find(
                      ({ itemId, type }) =>
                        itemId === item.itemId && type === "new_item_obtained",
                    )?.createdAt ?? null),
            })),
            falseActivities: activities.filter(isFalseActivity(discrepancy))
              .length,
          };
        }),

        reconcile: Effect.fn("Discrepancies.reconcile")(function* (seen) {
          const discrepancy = yield* findSeen(seen);
          const reconciled = yield* change(
            seen.accountId,
            discrepancy.items,
            isFalseActivity(discrepancy),
          );
          yield* save(seen, []);
          return reconciled;
        }),

        removeItems: Effect.fn("Discrepancies.removeItems")(function* ({
          itemIds,
          ...seen
        }) {
          const { items } = yield* findSeen(seen);
          const chosen = new Set(itemIds);
          const reconciled = yield* change(
            seen.accountId,
            items
              .filter((item) => chosen.has(item.itemId))
              .map((item) => ({ ...item, realQuantity: 0 })),
            Function.constTrue,
          );
          yield* save(
            seen,
            items.filter((item) => !chosen.has(item.itemId)),
          );
          return reconciled;
        }),

        dismiss: Effect.fn("Discrepancies.dismiss")(function* (seen) {
          yield* findSeen(seen);
          yield* save(seen, []);
        }),
      });
    }),
  );
}
