import { Array, Context, Effect, Layer, Option } from "effect";

import {
  type AccountNotFound,
  ActivityNotFound,
  type Banned,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";

import { ActivityMessages } from "../discord/activity-messages.ts";
import { Background } from "../platform/background.ts";
import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import * as ActivitiesSql from "./activities-sql.ts";

/** What players did, on their profile and in the feed of their clan. */
export class Activities extends Context.Service<
  Activities,
  {
    /** For a transaction. */
    readonly add: (by: {
      readonly accountId: AccountId;
      readonly clanName: string | null;
      readonly activities: ReadonlyArray<Activity>;
    }) => Effect.Effect<void>;
    /** For what only the plugin knows of. */
    readonly report: (
      id: AccountId,
      activities: ReadonlyArray<Activity>,
    ) => Effect.Effect<void, Banned | AccountNotFound>;
    readonly remove: (activity: {
      readonly id: string;
      readonly accountId: AccountId;
    }) => Effect.Effect<void, ActivityNotFound>;
  }
>()("runeprofile/Activities") {
  static readonly layer = Layer.effect(
    Activities,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* ActivitiesSql.make;
      const players = yield* Players;
      const activityMessages = yield* ActivityMessages;
      const newId = Effect.sync(() => crypto.randomUUID());

      const add = Effect.fn("Activities.add")(function* ({
        accountId,
        clanName,
        activities,
      }: {
        readonly accountId: AccountId;
        readonly clanName: string | null;
        readonly activities: ReadonlyArray<Activity>;
      }) {
        const rows = yield* Effect.forEach(activities, ({ type, data }) =>
          Effect.map(newId, (id) => ({ id, accountId, type, data })),
        );
        if (!Array.isReadonlyArrayNonEmpty(rows)) return;
        yield* queries.insert(rows);
        if (!clanName) return;
        yield* queries.insertInClan(
          Array.map(rows, ({ id, type }) => ({
            activityId: id,
            clanName: clanName.toLowerCase(),
            activityType: type,
          })),
        );
      });

      const report = Effect.fn("Activities.report")(function* (
        accountId: AccountId,
        activities: ReadonlyArray<Activity>,
      ) {
        const { username, accountType, clanName } = yield* transaction(
          Effect.tap(players.lock(accountId), ({ clanName }) =>
            add({ accountId, clanName, activities }),
          ),
        );
        if (activities.length === 0) return;
        const background = yield* Background;
        yield* background.run(
          "Posting activities",
          activityMessages.post({
            accountId,
            username,
            accountType,
            clanName,
            activities,
          }),
        );
      });

      const remove = Effect.fn("Activities.remove")(function* (activity: {
        readonly id: string;
        readonly accountId: AccountId;
      }) {
        const removed = yield* queries.remove(activity);
        if (Option.isNone(removed)) return yield* new ActivityNotFound();
      });

      return Activities.of({ add, report, remove });
    }),
  );
}
