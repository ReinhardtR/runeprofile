import { Context, type DateTime, Effect, Layer, Option } from "effect";

import type { Member } from "@runeprofile/contract/site/clans";
import type { InvalidCursor } from "@runeprofile/contract/site/errors";
import type { Activity, ActivityType } from "@runeprofile/domain/activity";
import type { ClanPage } from "@runeprofile/domain/clan";

import { ActivityCursor, MemberCursor } from "../paging/cursor.ts";
import { type Page, type PageQuery, readPage } from "../paging/page.ts";
import * as ClansSql from "./clans-sql.ts";

export interface FeedItem extends ClansSql.FeedRow {
  readonly activity: Activity;
}

const isKnown = (row: ClansSql.FeedRow): row is FeedItem =>
  row.activity !== null;

interface ActivitiesQuery extends PageQuery {
  /** Nothing for all of them. */
  readonly activityTypes?: ReadonlyArray<ActivityType>;
  readonly from?: DateTime.Utc;
  readonly to?: DateTime.Utc;
}

/** A clan is a name that players sync with. Capitals don't matter in it. */
export class Clans extends Context.Service<
  Clans,
  {
    /** Highest rank first. */
    readonly members: (
      clan: string,
      page: PageQuery,
    ) => Effect.Effect<Page<Member>, InvalidCursor>;
    readonly allMembers: (clan: string) => Effect.Effect<ReadonlyArray<Member>>;
    readonly countMembers: (clan: string) => Effect.Effect<number>;
    /** What a supporter put on it. */
    readonly page: (clan: string) => Effect.Effect<ClanPage | null>;
    /** Newest first. */
    readonly activities: (
      clan: string,
      query: ActivitiesQuery,
    ) => Effect.Effect<Page<FeedItem>, InvalidCursor>;
  }
>()("runeprofile/Clans") {
  static readonly layer = Layer.effect(
    Clans,
    Effect.gen(function* () {
      const queries = yield* ClansSql.make;

      const members = Effect.fn("Clans.members")(
        (clan: string, page: PageQuery) =>
          readPage(page, {
            schema: MemberCursor,
            query: (request) => queries.findMembers({ clan, ...request }),
            cursorOf: ({ username, clan: { rank } }) => ({ rank, username }),
          }),
      );

      const countMembers = Effect.fn("Clans.countMembers")(function* (
        clan: string,
      ) {
        const { total } = yield* queries.countMembers(clan);
        return total;
      });

      const page = Effect.fn("Clans.page")(function* (clan: string) {
        return Option.getOrNull(yield* queries.findPage(clan));
      });

      const activities = Effect.fn("Clans.activities")(
        (clan: string, query: ActivitiesQuery) =>
          readPage(query, {
            schema: ActivityCursor,
            query: (request) =>
              queries.findActivities({
                clan,
                types: query.activityTypes ?? [],
                from: query.from ?? null,
                to: query.to ?? null,
                ...request,
              }),
            cursorOf: ({ id, addedAt }) => ({ id, at: addedAt }),
          }).pipe(
            Effect.map((page) => ({
              ...page,
              rows: page.rows.filter(isKnown),
            })),
          ),
      );

      return Clans.of({
        members,
        allMembers: queries.findAllMembers,
        countMembers,
        page,
        activities,
      });
    }),
  );
}
