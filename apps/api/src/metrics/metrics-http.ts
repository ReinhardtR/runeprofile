import { Effect, Option } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import {
  EventLeaderboards as Counted,
  ExampleClan,
} from "@runeprofile/contract/site/metrics";

import { ClanMoments } from "../clans/clan-moments.ts";
import { Clans } from "../clans/clans.ts";
import { Api } from "../site/api.ts";
import { EventLeaderboards } from "./event-leaderboards.ts";
import * as MetricsSql from "./metrics-sql.ts";

/** The clan on the frontpage. */
const EXAMPLE_CLAN = "The Pax";
const LEADERS = { direction: "next", limit: 5 } as const;

const NOTHING_COUNTED: Counted = { clog: [], purples: [], updatedAt: null };

const keepFor = (control: string) => ({
  headers: { "cache-control": control },
});

export const MetricsHttp = HttpApiBuilder.group(
  Api,
  "metrics",
  Effect.fnUntraced(function* (handlers) {
    const queries = yield* MetricsSql.make;
    const clans = yield* Clans;
    const clanMoments = yield* ClanMoments;
    const eventLeaderboards = yield* EventLeaderboards;

    return handlers.handleAll({
      get: () => queries.estimateCounts(undefined),

      exampleClan: Effect.fnUntraced(function* () {
        const { members, total, moments } = yield* Effect.all(
          {
            members: Effect.orDie(clans.members(EXAMPLE_CLAN, LEADERS)),
            total: clans.countMembers(EXAMPLE_CLAN),
            moments: Effect.asSome(clanMoments.get(EXAMPLE_CLAN)).pipe(
              Effect.catchCause((cause) =>
                Effect.as(
                  Effect.logError("Reading the example clan failed", cause),
                  Option.none(),
                ),
              ),
            ),
          },
          { concurrency: "unbounded" },
        );
        return yield* HttpServerResponse.schemaJson(ExampleClan)(
          {
            clan: { name: EXAMPLE_CLAN, total, members: members.rows },
            moments: Option.getOrElse(moments, () => []),
          },
          // The frontpage does without, but not for hours.
          Option.isNone(moments) ? keepFor("public, max-age=60") : {},
        ).pipe(Effect.orDie);
      }),

      eventLeaderboards: Effect.fnUntraced(function* () {
        const { isLive, counted } = yield* eventLeaderboards.get;
        const control = Option.isSome(counted)
          ? "public, max-age=60"
          : "no-store";
        return yield* HttpServerResponse.schemaJson(Counted)(
          Option.getOrElse(counted, () => NOTHING_COUNTED),
          isLive ? keepFor(control) : {},
        ).pipe(Effect.orDie);
      }),
    });
  }),
);

/** For tabs that were open when the leaderboards moved. */
export const MovedLeaderboards = HttpRouter.add(
  "GET",
  "/metrics/event-leaderboards",
  HttpServerResponse.redirect("../frontpage/leaderboards", { status: 308 }),
);
