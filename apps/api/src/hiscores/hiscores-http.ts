import { Effect, Option, Predicate, Schema } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { HiscoresError } from "@runeprofile/contract/site/errors";
import type { Leaderboard } from "@runeprofile/contract/site/hiscores";

import { OtherSites } from "../platform/other-sites.ts";
import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { hiscoresUrl } from "./hiscores.ts";

/** Someone is looking at a page, and can wait longer than a sync can. */
const TIME_LIMIT = "20 seconds";

export const HiscoresHttp = HttpApiBuilder.group(
  Api,
  "hiscores",
  Effect.fnUntraced(function* (handlers) {
    const otherSites = yield* OtherSites;

    /** As they come. What we don't know in there goes to the website too. */
    const fetchEntry = Effect.fn("Hiscores.fetchEntry")(
      (leaderboard: Leaderboard, username: string) =>
        otherSites
          .get(hiscoresUrl(leaderboard, username), Schema.Unknown, {
            timeLimit: TIME_LIMIT,
          })
          .pipe(
            Effect.tapError(({ cause }) =>
              addToLog({ hiscores_error: String(cause) }),
            ),
            // What an empty answer is read as.
            Effect.map(Option.filter(Predicate.isNotNull)),
            Effect.flatMap(Effect.fromOption),
            Effect.mapError(() => new HiscoresError()),
          ),
    );

    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { leaderboard, username } }) {
        yield* addToLog({ username, leaderboard });
        return HttpServerResponse.jsonUnsafe(
          yield* fetchEntry(leaderboard, username),
        );
      }),

      batch: Effect.fnUntraced(function* ({
        payload: { usernames, leaderboard },
      }) {
        yield* addToLog({ leaderboard, username_count: usernames.length });
        const found = yield* Effect.forEach(
          usernames,
          (username) =>
            fetchEntry(leaderboard, username).pipe(
              Effect.orElseSucceed(() => null),
              Effect.map((hiscores) => [username, hiscores] as const),
            ),
          { concurrency: "unbounded" },
        );
        return HttpServerResponse.jsonUnsafe(Object.fromEntries(found));
      }),
    });
  }),
);
