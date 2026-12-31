import { Context, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import type { AccountId } from "@runeprofile/domain/account";

import { type NotDone, notDone } from "../api/not-done.ts";
import { ProfileCache } from "../platform/profile-cache.ts";
import { transaction } from "../platform/transaction.ts";
import type { ItemFilter, ItemPage } from "./items-api.ts";
import * as ItemsSql from "./items-sql.ts";

export class Items extends Context.Service<
  Items,
  {
    readonly list: (filter: ItemFilter) => Effect.Effect<ItemPage>;
    /** All of them, or none when they don't have one. */
    readonly remove: (selection: {
      readonly accountId: AccountId;
      readonly itemIds: ReadonlyArray<number>;
    }) => Effect.Effect<void, NotDone>;
    readonly setQuantity: (change: {
      readonly accountId: AccountId;
      readonly itemId: number;
      readonly quantity: number;
    }) => Effect.Effect<void, NotDone>;
    readonly clear: (accountId: AccountId) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/Items") {
  static readonly layer = Layer.effect(
    Items,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* ItemsSql.make;
      const profileCache = yield* ProfileCache;

      const change = Effect.fnUntraced(function* (
        accountId: AccountId,
        itemIds: ReadonlyArray<number>,
        apply: Effect.Effect<void>,
      ) {
        yield* Effect.gen(function* () {
          yield* queries.lock(accountId);
          const found = yield* queries.findWithAll({ accountId, itemIds });
          if (Option.isNone(found)) {
            return yield* notDone(
              "They don't have some of these items anymore. Nothing was changed.",
            );
          }
          yield* apply;
        }).pipe(transaction(sql));
        yield* profileCache.forget(accountId);
      });

      return Items.of({
        list: Effect.fn("Items.list")(function* (filter) {
          const items = yield* queries.list(filter);
          return { items, ...(yield* queries.count(filter)) };
        }),

        remove: Effect.fn("Items.remove")(function* (selection) {
          const { accountId, itemIds } = selection;
          yield* change(accountId, itemIds, queries.remove(selection));
        }),

        setQuantity: Effect.fn("Items.setQuantity")(function* ({
          accountId,
          itemId,
          quantity,
        }) {
          const selection = { accountId, itemIds: [itemId] };
          yield* change(
            accountId,
            selection.itemIds,
            quantity === 0
              ? queries.remove(selection)
              : queries.setQuantities({ ...selection, quantities: [quantity] }),
          );
        }),

        clear: Effect.fn("Items.clear")(function* (accountId) {
          yield* change(accountId, [], queries.clear(accountId));
        }),
      });
    }),
  );
}
