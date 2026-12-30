import { Context, type DateTime, Effect, Layer } from "effect";

import {
  AccountNotFound,
  type InvalidCursor,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import type { Activity, ActivityType } from "@runeprofile/domain/activity";

import { ActivityCursor } from "../paging/cursor.ts";
import { type Page, type PageQuery, readPage } from "../paging/page.ts";
import * as ActivitiesSql from "./activities-sql.ts";
import { Players } from "./activities-sql.ts";

export interface FeedItem extends ActivitiesSql.FeedRow {
  readonly activity: Activity;
}

const isKnown = (row: ActivitiesSql.FeedRow): row is FeedItem =>
  row.activity !== null;

export interface ActivitiesQuery extends PageQuery {
  /** Nothing for all of them. */
  readonly activityTypes?: ReadonlyArray<ActivityType>;
  readonly from?: DateTime.Utc;
  readonly to?: DateTime.Utc;
}

const PAGE_SIZE = 10;

/** What players did, newest first. */
export class Activities extends Context.Service<
  Activities,
  {
    /** Empty without a profile. */
    readonly ofAccount: (
      id: AccountId,
      query: ActivitiesQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor>;
    readonly ofPlayer: (
      username: string,
      query: ActivitiesQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor | AccountNotFound>;
    readonly ofGroup: (
      name: string,
      query: ActivitiesQuery,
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

      const read = (players: Players, query: ActivitiesQuery) =>
        readPage(query, {
          schema: ActivityCursor,
          query: (request) =>
            queries.find({
              players,
              types: query.activityTypes ?? [],
              from: query.from ?? null,
              to: query.to ?? null,
              offset: 0,
              ...request,
            }),
          cursorOf: ({ id, createdAt }) => ({ id, at: createdAt }),
        }).pipe(
          Effect.map((page) => ({ ...page, rows: page.rows.filter(isKnown) })),
        );

      const readOrFail = Effect.fnUntraced(function* (
        players: Players,
        query: ActivitiesQuery,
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
        (id: AccountId, query: ActivitiesQuery) =>
          read(Players.cases.Account.make({ id }), query),
      );
      const ofPlayer = Effect.fn("Activities.ofPlayer")(
        (username: string, query: ActivitiesQuery) =>
          readOrFail(Players.cases.Username.make({ username }), query),
      );
      const ofGroup = Effect.fn("Activities.ofGroup")(
        (name: string, query: ActivitiesQuery) =>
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
