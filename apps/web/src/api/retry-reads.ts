import { Context, type Duration, Effect, Schedule } from "effect";
import {
  HttpClient,
  type HttpClientError,
  type HttpClientRequest,
  type HttpClientResponse,
} from "effect/http";

import { pageInUse } from "../browser/page-in-use.ts";

/** How often a request is tried again. Never on the server: the page waits. */
export const Retries = Context.Reference<number>("runeprofile/site/Retries", {
  defaultValue: () => 3,
});

/** Changes nothing, but its list of names doesn't fit in a URL. */
const READ_WITH_POST = /\/hiscores\/batch$/;

/** Without these, a page says at once that it can't be shown. */
const WHOLE_PAGE = /\/(profiles\/[^/]+(\/progress)?|(clans|groups)\/[^/]+)$/;

/** The page shows something else without these, so nobody should wait. */
const HAS_STAND_IN =
  /\/(clans\/[^/]+\/moments|metrics\/example-clan|customize\/session)$/;

type Tried =
  HttpClientError.HttpClientError | HttpClientResponse.HttpClientResponse;

const canTryAgain = ({ method, url }: HttpClientRequest.HttpClientRequest) =>
  (method === "GET" || READ_WITH_POST.test(url)) &&
  !WHOLE_PAGE.test(url) &&
  !HAS_STAND_IN.test(url);

/** Only for another try. The first one goes out at once. */
const whenPageInUse = <A, E, R>(attempt: Effect.Effect<A, E, R>) =>
  Effect.flatMap(Schedule.CurrentMetadata, (previous) =>
    previous.attempt === 0 ? attempt : Effect.andThen(pageInUse, attempt),
  );

/**
 * Tries again after 1, 2 and 4 seconds, when no whole answer came or one that
 * can be different the next time. "Not found" stays "not found".
 */
export const retryReads =
  (retries: number) => (client: HttpClient.HttpClient) =>
    client.pipe(
      // So an answer that is cut off halfway counts too.
      HttpClient.tap((response) => response.arrayBuffer),
      HttpClient.transformResponse(whenPageInUse),
      HttpClient.retryTransient({
        while: ({ reason }) => reason._tag === "DecodeError",
        schedule: Schedule.exponential("1 second").pipe(
          Schedule.while(
            (tried: Schedule.Metadata<Duration.Duration, Tried>) =>
              tried.attempt <= retries &&
              canTryAgain(tried.input.request) &&
              HttpClient.retryAfterAtMost("10 seconds")(tried),
          ),
        ),
      }),
    );
