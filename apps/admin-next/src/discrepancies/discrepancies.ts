import {
  Array,
  Context,
  Effect,
  Layer,
  Option,
  Order,
  Schema,
  Stream,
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
  type ListedDiscrepancy,
  type Reconciled,
} from "./discrepancies-api.ts";
import * as DiscrepanciesSql from "./discrepancies-sql.ts";
import { othersOf } from "./needs-a-look.ts";

const PREFIX = "item-discrepancy:";
const MAX_LISTED = 100;
/** Each one that is saved is a request, and a Worker has only so many. */
const MAX_READ = 5 * MAX_LISTED;

/** Old ones also have items of which only the quantity is different. */
const Saved = Schema.fromJsonString(
  Schema.Struct({
    ...Discrepancy.fields,
    items: Schema.Array(
      Schema.Struct({
        ...Discrepancy.fields.items.value.fields,
        realQuantity: Schema.Finite,
      }),
    ),
  }),
);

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
    readonly list: Effect.Effect<ReadonlyArray<ListedDiscrepancy>>;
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
        const found = yield* Schema.decodeEffect(Saved)(saved).pipe(
          Effect.tapCause((cause) =>
            Effect.logError("A discrepancy can't be read", cause),
          ),
          Effect.option,
        );
        return found.pipe(
          Option.map(({ items, ...discrepancy }) => ({
            ...discrepancy,
            items: items.filter((item) => item.realQuantity === 0),
          })),
          // A full log corrects quantities by itself.
          Option.filter(({ items }) => items.length > 0),
        );
      });

      /** Only what a list shows of each, with one question for all of them. */
      const withoutItems = Effect.fnUntraced(function* (
        discrepancies: ReadonlyArray<Discrepancy>,
      ) {
        const announced = yield* queries.listAnnounced({
          accountIds: discrepancies.map(({ accountId }) => accountId),
          itemIds: Array.dedupe(
            discrepancies.flatMap(({ items }) =>
              items.map(({ itemId }) => itemId),
            ),
          ),
        });
        const times = new Map(
          announced.map(({ accountId, announcedAt, itemId }) => [
            `${accountId} ${itemId}`,
            announcedAt,
          ]),
        );
        return discrepancies.map(
          ({ accountId, detectedAt, items, username }): ListedDiscrepancy => ({
            accountId,
            username,
            detectedAt,
            itemCount: items.length,
            otherItemIds: othersOf(
              items.map((item) => ({
                ...item,
                announcedAt: times.get(`${accountId} ${item.itemId}`) ?? null,
              })),
            ),
          }),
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
      const remove = Effect.fnUntraced(function* (
        accountId: AccountId,
        itemIds: ReadonlyArray<number>,
      ) {
        const activities = yield* Effect.gen(function* () {
          yield* itemsQueries.lock(accountId);
          const activities = yield* queries.listItemActivities({
            accountId,
            itemIds,
          });
          yield* itemsQueries.remove({ accountId, itemIds });
          yield* activitiesQueries.remove({
            accountId,
            activityIds: activities.map(({ id }) => id),
          });
          return activities;
        }).pipe(transaction(sql));
        yield* profileCache.forget(accountId);
        return {
          itemsRemoved: itemIds.length,
          activitiesRemoved: activities.length,
        };
      });

      return Discrepancies.of({
        list: Stream.paginate(undefined, (cursor: string | undefined) =>
          Effect.map(
            Effect.promise(() =>
              KV.list({
                prefix: PREFIX,
                limit: MAX_LISTED,
                ...(cursor !== undefined && { cursor }),
              }),
            ),
            ({ cursor, keys }) => [keys, Option.fromUndefinedOr(cursor)],
          ),
        ).pipe(
          Stream.take(MAX_READ),
          Stream.mapEffect(({ name }) => read(name), { concurrency: 6 }),
          Stream.filter(Option.isSome),
          Stream.map(({ value }) => value),
          Stream.take(MAX_LISTED),
          Stream.runCollect,
          Effect.map(Array.sort(newestFirst)),
          Effect.flatMap(withoutItems),
          Effect.withSpan("Discrepancies.list"),
        ),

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
                activities.find(
                  ({ itemId, type }) =>
                    itemId === item.itemId && type === "new_item_obtained",
                )?.createdAt ?? null,
            })),
            falseActivities: activities.length,
          };
        }),

        reconcile: Effect.fn("Discrepancies.reconcile")(function* (seen) {
          const { items } = yield* findSeen(seen);
          const reconciled = yield* remove(
            seen.accountId,
            items.map(({ itemId }) => itemId),
          );
          yield* save(seen, []);
          return reconciled;
        }),

        removeItems: Effect.fn("Discrepancies.removeItems")(function* ({
          itemIds,
          ...seen
        }) {
          const { items } = yield* findSeen(seen);
          const isChosen = ({ itemId }: Discrepancy["items"][number]) =>
            itemIds.includes(itemId);
          const reconciled = yield* remove(
            seen.accountId,
            items.filter(isChosen).map(({ itemId }) => itemId),
          );
          yield* save(
            seen,
            items.filter((item) => !isChosen(item)),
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
