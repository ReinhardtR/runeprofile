import { Array, Context, DateTime, Effect, Layer, Option, Order } from "effect";

import { EventLeaderboards as Counted } from "@runeprofile/contract/site/metrics";
import {
  type FrontpageEvent,
  isFrontpageEventLive,
} from "@runeprofile/runescape/frontpage-event";

import { Kv } from "../platform/kv.ts";
import * as MetricsSql from "./metrics-sql.ts";
import type { Place } from "./metrics-sql.ts";

const keyOf = (event: FrontpageEvent) => `event-leaderboards:${event.name}`;

const highestFirst = Order.flip(Order.Number);

/**
 * Who has the most of the items of the event on the frontpage. Counting reads
 * from thousands of players, so that happens every hour and not for a visitor.
 */
export class EventLeaderboards extends Context.Service<
  EventLeaderboards,
  {
    readonly get: Effect.Effect<{
      readonly isLive: boolean;
      /** None until the first time after the event started. */
      readonly counted: Option.Option<Counted>;
    }>;
    readonly recount: Effect.Effect<void>;
  }
>()("runeprofile/EventLeaderboards") {
  static readonly layer = (event: FrontpageEvent | null) =>
    Layer.effect(
      EventLeaderboards,
      Effect.gen(function* () {
        if (event === null || !isFrontpageEventLive(event)) {
          return EventLeaderboards.of({
            get: Effect.succeed({ isLive: false, counted: Option.none() }),
            recount: Effect.void,
          });
        }
        const kv = yield* Kv;
        const queries = yield* MetricsSql.make;
        const { clogItemIds, purpleItemIds } = event;

        const leaderboardOf = (
          places: ReadonlyArray<Place>,
          name: Place["leaderboard"],
          rankedBy: (place: Place) => number,
          itemIds: ReadonlyArray<number>,
        ) =>
          Array.sortWith(
            places.filter(({ leaderboard }) => leaderboard === name),
            rankedBy,
            highestFirst,
          ).map((place) => ({
            ...place,
            items: itemIds.flatMap((id) =>
              place.items.filter((item) => item.id === id),
            ),
          }));

        const recount = Effect.gen(function* () {
          const places = yield* queries.findBest({
            clogItemIds,
            purpleItemIds,
          });
          const counted: Counted = {
            clog: leaderboardOf(places, "clog", (p) => p.obtained, clogItemIds),
            purples: leaderboardOf(
              places,
              "purples",
              (p) => p.quantity,
              purpleItemIds,
            ),
            updatedAt: DateTime.formatIso(yield* DateTime.now),
          };
          // Longer than a few runs that fail, but not than the event.
          yield* kv.put(keyOf(event), Counted, counted, {
            expiresIn: "4 hours",
          });
        }).pipe(Effect.orDie, Effect.withSpan("EventLeaderboards.recount"));

        return EventLeaderboards.of({
          get: kv.get(keyOf(event), Counted).pipe(
            Effect.orDie,
            Effect.map((counted) => ({ isLive: true, counted })),
          ),
          recount,
        });
      }),
    );
}
