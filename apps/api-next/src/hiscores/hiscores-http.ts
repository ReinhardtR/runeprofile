import { Effect } from "effect";
import { HttpClient, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { HiscoresError } from "@runeprofile/contract/site/errors";
import type { Leaderboard } from "@runeprofile/contract/site/hiscores";
import { HISCORE_LEADERBOARDS } from "@runeprofile/runescape/hiscores";

import { RequestLog } from "../platform/request-log.ts";
import { Api } from "../site/api.ts";

const log = (fields: { readonly [field: string]: unknown }) =>
  Effect.flatMap(RequestLog, (log) => log.add(fields));

/** The hiscores can hang, and there has to be time left to answer. */
const TIME_LIMIT = "20 seconds";

export const HiscoresHttp = HttpApiBuilder.group(
  Api,
  "hiscores",
  Effect.fnUntraced(function* (handlers) {
    const client = yield* HttpClient.HttpClient;

    /** As they come. What we don't know in there goes to the website too. */
    const read = Effect.fn("Hiscores.read")(
      function* (leaderboard: Leaderboard, username: string) {
        const { url } = HISCORE_LEADERBOARDS[leaderboard];
        const response = yield* client
          .get(`${url}?player=${encodeURIComponent(username)}`)
          .pipe(Effect.orDie);
        if (response.status < 200 || response.status >= 300) {
          return yield* new HiscoresError();
        }
        const hiscores = yield* Effect.orDie(response.json);
        // What an empty answer is read as.
        if (hiscores === null) return yield* new HiscoresError();
        return hiscores;
      },
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    );

    return handlers.handleAll({
      get: Effect.fnUntraced(function* ({ params: { leaderboard, username } }) {
        yield* log({ username, leaderboard });
        return HttpServerResponse.jsonUnsafe(
          yield* read(leaderboard, username),
        );
      }),

      batch: Effect.fnUntraced(function* ({
        payload: { usernames, leaderboard },
      }) {
        yield* log({ leaderboard, username_count: usernames.length });
        const found = yield* Effect.forEach(
          usernames,
          (username) =>
            read(leaderboard, username).pipe(
              Effect.timeout(TIME_LIMIT),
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
