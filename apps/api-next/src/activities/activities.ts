import { Context, Effect, Layer, Option } from "effect";

import {
  AccountNotFound,
  ActivityNotFound,
  type Banned,
  type InvalidCursor,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";

import { ActivityMessages } from "../discord/activity-messages.ts";
import type { Page } from "../paging/page.ts";
import { Background } from "../platform/background.ts";
import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import * as ActivitiesSql from "./activities-sql.ts";
import { Whose } from "./activities-sql.ts";
import {
  type FeedQuery,
  type KnownActivity,
  hasKnownActivity,
  readFeed,
} from "./feed.ts";

export type FeedItem = KnownActivity<ActivitiesSql.FeedRow>;

const PAGE_SIZE = 10;

/** What players did, on their profile and in the feed of their clan or group. */
export class Activities extends Context.Service<
  Activities,
  {
    /** Empty without a profile. */
    readonly ofAccount: (
      id: AccountId,
      query: FeedQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor>;
    readonly ofPlayer: (
      username: string,
      query: FeedQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor | AccountNotFound>;
    readonly ofGroup: (
      name: string,
      query: FeedQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor | AccountNotFound>;
    /** By the number of the page, from 1. */
    readonly pageOfGroup: (
      name: string,
      page: number,
    ) => Effect.Effect<{
      readonly pageSize: number;
      /** On all pages. */
      readonly total: number;
      readonly rows: ReadonlyArray<FeedItem>;
    }>;
    /** For a transaction. Gives their ids. */
    readonly add: (by: {
      readonly accountId: AccountId;
      readonly clanName: string | null;
      readonly activities: ReadonlyArray<Activity>;
      /** Now without it. */
      readonly at?: string | null;
    }) => Effect.Effect<ReadonlyArray<string>>;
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

      const findPage = (whose: Whose, query: FeedQuery) =>
        readFeed(
          query,
          (request) => queries.find({ whose, offset: 0, ...request }),
          ({ createdAt }) => createdAt,
        );

      const findPageOrFail = Effect.fnUntraced(function* (
        whose: Whose,
        query: FeedQuery,
      ) {
        const page = yield* findPage(whose, query);
        // Whoever did something exists.
        if (page.rows.length === 0) {
          const { exist } = yield* queries.exist(whose);
          if (!exist) return yield* new AccountNotFound();
        }
        return page;
      });

      const ofAccount = Effect.fn("Activities.ofAccount")(
        (id: AccountId, query: FeedQuery) =>
          findPage(Whose.cases.Account.make({ id }), query),
      );
      const ofPlayer = Effect.fn("Activities.ofPlayer")(
        (username: string, query: FeedQuery) =>
          findPageOrFail(Whose.cases.Username.make({ username }), query),
      );
      const ofGroup = Effect.fn("Activities.ofGroup")(
        (name: string, query: FeedQuery) =>
          findPageOrFail(Whose.cases.Group.make({ name }), query),
      );

      const pageOfGroup = Effect.fn("Activities.pageOfGroup")(function* (
        name: string,
        page: number,
      ) {
        const whose = Whose.cases.Group.make({ name });
        const { rows, count } = yield* Effect.all(
          {
            rows: queries.find({
              whose,
              types: [],
              from: null,
              to: null,
              cursor: null,
              direction: "next",
              limit: PAGE_SIZE,
              offset: (page - 1) * PAGE_SIZE,
            }),
            count: queries.count(whose),
          },
          { concurrency: "unbounded" },
        );
        return {
          pageSize: PAGE_SIZE,
          total: count.total,
          rows: rows.filter(hasKnownActivity),
        };
      });

      const add = Effect.fn("Activities.add")(function* ({
        accountId,
        clanName,
        activities,
        at = null,
      }: {
        readonly accountId: AccountId;
        readonly clanName: string | null;
        readonly activities: ReadonlyArray<Activity>;
        readonly at?: string | null;
      }) {
        if (activities.length === 0) return [];
        const ids = yield* Effect.forEach(activities, () => newId);
        yield* queries.insert({
          accountId,
          clanName: clanName?.toLowerCase() || null,
          at,
          ids,
          types: activities.map(({ type }) => type),
          data: activities.map(({ data }) => data),
        });
        return ids;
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

      return Activities.of({
        ofAccount,
        ofPlayer,
        ofGroup,
        pageOfGroup,
        add,
        report,
        remove,
      });
    }),
  );
}
