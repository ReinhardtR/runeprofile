import { type DateTime, Effect, Schema } from "effect";

import { Direction } from "@runeprofile/contract/paging";
import type { Timestamp } from "@runeprofile/database";
import { type Activity, ActivityType } from "@runeprofile/domain/activity";

import { ActivityCursor } from "../paging/cursor.ts";
import { type PageQuery, readPage } from "../paging/page.ts";

export interface FeedQuery extends PageQuery {
  /** Nothing for all of them. */
  readonly activityTypes?: ReadonlyArray<ActivityType>;
  readonly from?: DateTime.Utc;
  readonly to?: DateTime.Utc;
}

/** What a query for a page of a feed gets. */
export const FeedRequest = Schema.Struct({
  /** None for all of them. */
  types: Schema.Array(ActivityType),
  from: Schema.NullOr(Schema.DateTimeUtcFromString),
  to: Schema.NullOr(Schema.DateTimeUtcFromString),
  cursor: Schema.NullOr(Schema.toType(ActivityCursor)),
  direction: Direction,
  limit: Schema.Int,
});
export type FeedRequest = typeof FeedRequest.Type;

interface Row {
  readonly id: string;
  /** Null when we don't understand it. */
  readonly activity: Activity | null;
}
export type KnownActivity<A extends Row> = A & { readonly activity: Activity };

export const hasKnownActivity = <A extends Row>(
  row: A,
): row is KnownActivity<A> => row.activity !== null;

/** Reads a page of a feed, without what we don't understand. */
export const readFeed = <A extends Row>(
  query: FeedQuery,
  find: (request: FeedRequest) => Effect.Effect<ReadonlyArray<A>>,
  /** What the feed is sorted by. */
  timeOf: (row: A) => Timestamp.Timestamp,
) =>
  readPage(query, {
    schema: ActivityCursor,
    query: (request) =>
      find({
        types: query.activityTypes ?? [],
        from: query.from ?? null,
        to: query.to ?? null,
        ...request,
      }),
    cursorOf: (row) => ({ id: row.id, at: timeOf(row) }),
  }).pipe(
    Effect.map((page) => ({
      ...page,
      rows: page.rows.filter(hasKnownActivity),
    })),
  );
