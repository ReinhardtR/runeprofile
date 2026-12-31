import { Effect, Predicate } from "effect";
import {
  HttpClient,
  HttpClientResponse,
  HttpServerResponse,
} from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { HiscoresError } from "@runeprofile/contract/site/errors";
import type { Leaderboard } from "@runeprofile/contract/site/hiscores";

import { addToLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";
import { hiscoresUrl } from "./hiscores.ts";

/** The hiscores can hang, and there has to be time left to answer. */
const TIME_LIMIT = "20 seconds";

export const HiscoresHttp = HttpApiBuilder.group(
  Api,
  "hiscores",
  Effect.fnUntraced(function* (handlers) {
    const client = yield* HttpClient.HttpClient;

    /** As they come. What we don't know in there goes to the website too. */
    const fetchEntry = Effect.fn("Hiscores.fetchEntry")((
      leaderboard: Leaderboard,
      username: string,
    ) => {
      return client.get(hiscoresUrl(leaderboard, username)).pipe(
        Effect.orDie,
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.mapError(() => new HiscoresError()),
        Effect.flatMap(({ json }) => Effect.orDie(json)),
        // What an empty answer is read as.
        Effect.filterOrFail(Predicate.isNotNull, () => new HiscoresError()),
        Effect.timeoutOrElse({
          duration: TIME_LIMIT,
          orElse: () => Effect.die(new Error("The hiscores are silent")),
        }),
      );
    });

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
              Effect.catchCause(() => Effect.succeed(null)),
              Effect.map((hiscores) => [username, hiscores] as const),
            ),
          { concurrency: "unbounded" },
        );
        return HttpServerResponse.jsonUnsafe(Object.fromEntries(found));
      }),
    });
  }),
);
