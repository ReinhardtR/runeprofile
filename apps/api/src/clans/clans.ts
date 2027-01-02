import { Context, Effect, Layer, Option } from "effect";

import type { Member } from "@runeprofile/contract/site/clans";
import type { InvalidCursor } from "@runeprofile/contract/site/errors";
import type {
  FoundClan,
  SupportingClan,
} from "@runeprofile/contract/site/search";
import type { ClanPage } from "@runeprofile/domain/clan";
import { inSearchOrder } from "@runeprofile/domain/search-order";

import {
  type FeedQuery,
  type KnownActivity,
  readFeed,
} from "../activities/feed.ts";
import { MemberCursor } from "../paging/cursor.ts";
import { type Page, type PageQuery, readPage } from "../paging/page.ts";
import * as ClansSql from "./clans-sql.ts";

export type FeedItem = KnownActivity<ClansSql.FeedRow>;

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
    /** The clans whose name starts with this, in the order of a search. */
    readonly search: (
      start: string,
      limit: number,
    ) => Effect.Effect<ReadonlyArray<FoundClan>>;
    /** The ones whose page shows, most active first. */
    readonly supporting: Effect.Effect<ReadonlyArray<SupportingClan>>;
    /** What a supporter put on it. */
    readonly page: (clan: string) => Effect.Effect<ClanPage | null>;
    /** Newest first. */
    readonly activities: (
      clan: string,
      query: FeedQuery,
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

      const search = Effect.fn("Clans.search")(function* (
        start: string,
        limit: number,
      ) {
        if (start === "") return [];
        const found = (yield* queries.search({ start, limit })).map(
          ({ hasPage, ...clan }) => ({ ...clan, isSupporter: hasPage }),
        );
        return inSearchOrder(found, start, (clan) => clan).slice(0, limit);
      });

      const page = Effect.fn("Clans.page")(function* (clan: string) {
        return Option.getOrNull(yield* queries.findPage(clan));
      });

      const activities = Effect.fn("Clans.activities")(
        (clan: string, query: FeedQuery) =>
          readFeed(
            query,
            (request) => queries.findActivities({ clan, ...request }),
            ({ addedAt }) => addedAt,
          ),
      );

      return Clans.of({
        members,
        allMembers: queries.findAllMembers,
        countMembers,
        search,
        supporting: queries.findSupporting(undefined),
        page,
        activities,
      });
    }),
  );
}
