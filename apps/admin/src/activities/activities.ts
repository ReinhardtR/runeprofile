import { Context, Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";

import { AccountNotFound } from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import { type NotDone, notDone } from "../api/not-done.ts";
import { transaction } from "../platform/transaction.ts";
import type {
  ActivityUpdate,
  NewActivity,
  SavedActivity,
} from "./activities-api.ts";
import * as ActivitiesSql from "./activities-sql.ts";

const notTheirs = notDone(
  "Some of these activities aren't there anymore. Nothing was changed.",
);

export class Activities extends Context.Service<
  Activities,
  {
    readonly list: (filter: {
      readonly accountId: AccountId;
      readonly page: number;
      readonly type: string | null;
    }) => Effect.Effect<{
      readonly activities: ReadonlyArray<SavedActivity>;
      readonly counts: ReadonlyArray<{
        readonly type: string;
        readonly count: number;
      }>;
    }>;
    readonly create: (
      activity: NewActivity,
    ) => Effect.Effect<void, AccountNotFound | NotDone>;
    readonly update: (update: ActivityUpdate) => Effect.Effect<void, NotDone>;
    /** All of them, or none when one isn't theirs. */
    readonly remove: (selection: {
      readonly accountId: AccountId;
      readonly activityIds: ReadonlyArray<string>;
    }) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/admin/Activities") {
  static readonly layer = Layer.effect(
    Activities,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const queries = yield* ActivitiesSql.make;

      return Activities.of({
        list: Effect.fn("Activities.list")((filter) =>
          Effect.all({
            activities: queries.list(filter),
            counts: queries.countByType(filter.accountId),
          }),
        ),

        create: Effect.fn("Activities.create")(function* (activity) {
          const account = yield* queries.findClan(activity.accountId);
          if (Option.isNone(account)) return yield* new AccountNotFound();
          const { clanName } = account.value;
          const created = yield* queries.create(activity);
          if (Option.isNone(created)) {
            return yield* notDone("This activity was added already.");
          }
          if (clanName !== null) {
            yield* queries.addToClan({ id: activity.id, clanName });
          }
        }, transaction(sql)),

        update: Effect.fn("Activities.update")(function* (update) {
          const updated = yield* queries.update(update);
          if (Option.isNone(updated)) return yield* notTheirs;
        }),

        remove: Effect.fn("Activities.remove")(function* (selection) {
          const removed = yield* queries.remove(selection);
          if (removed.length !== new Set(selection.activityIds).size) {
            return yield* notTheirs;
          }
        }, transaction(sql)),
      });
    }),
  );
}
