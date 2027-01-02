import { Effect, Redacted, flow } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";

/** Calls Discord as our bot. */
export const make = (token: Redacted.Redacted) =>
  Effect.map(
    HttpClient.HttpClient,
    flow(
      HttpClient.mapRequest(
        flow(
          HttpClientRequest.prependUrl("https://discord.com/api/v10"),
          HttpClientRequest.setHeader(
            "authorization",
            `Bot ${Redacted.value(token)}`,
          ),
        ),
      ),
      // A Worker takes the token along to wherever a redirect goes.
      HttpClient.transformResponse(
        Effect.provideService(FetchHttpClient.RequestInit, {
          redirect: "manual",
        }),
      ),
    ),
  );
