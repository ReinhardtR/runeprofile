import { Context, Effect, Layer } from "effect";

import {
  AccountNotFound,
  type InvalidCursor,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";

import type { Page } from "../paging/page.ts";
import * as ActivitiesSql from "./activities-sql.ts";
import { Players } from "./activities-sql.ts";
import { type FeedQuery, type Known, isKnown, readFeed } from "./feed.ts";

export type FeedItem = Known<ActivitiesSql.FeedRow>;

const PAGE_SIZE = 10;

/** What players did, newest first. */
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
  }
>()("runeprofile/Activities") {
  static readonly layer = Layer.effect(
    Activities,
    Effect.gen(function* () {
      const queries = yield* ActivitiesSql.make;

      const read = (players: Players, query: FeedQuery) =>
        readFeed(
          query,
          (request) => queries.find({ players, offset: 0, ...request }),
          ({ createdAt }) => createdAt,
        );

      const readOrFail = Effect.fnUntraced(function* (
        players: Players,
        query: FeedQuery,
      ) {
        const page = yield* read(players, query);
        // Whoever did something exists.
        if (page.rows.length === 0) {
          const { exist } = yield* queries.exist(players);
          if (!exist) return yield* new AccountNotFound();
        }
        return page;
      });

      const ofAccount = Effect.fn("Activities.ofAccount")(
        (id: AccountId, query: FeedQuery) =>
          read(Players.cases.Account.make({ id }), query),
      );
      const ofPlayer = Effect.fn("Activities.ofPlayer")(
        (username: string, query: FeedQuery) =>
          readOrFail(Players.cases.Username.make({ username }), query),
      );
      const ofGroup = Effect.fn("Activities.ofGroup")(
        (name: string, query: FeedQuery) =>
          readOrFail(Players.cases.Group.make({ name }), query),
      );

      const pageOfGroup = Effect.fn("Activities.pageOfGroup")(function* (
        name: string,
        page: number,
      ) {
        const players = Players.cases.Group.make({ name });
        const { rows, count } = yield* Effect.all(
          {
            rows: queries.find({
              players,
              types: [],
              from: null,
              to: null,
              cursor: null,
              direction: "next",
              limit: PAGE_SIZE,
              offset: (page - 1) * PAGE_SIZE,
            }),
            count: queries.count(players),
          },
          { concurrency: "unbounded" },
        );
        return {
          pageSize: PAGE_SIZE,
          total: count.total,
          rows: rows.filter(isKnown),
        };
      });

      return Activities.of({ ofAccount, ofPlayer, ofGroup, pageOfGroup });
    }),
  );
}
