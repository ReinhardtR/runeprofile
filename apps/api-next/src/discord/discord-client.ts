import { Effect, Redacted, flow } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

/** Calls Discord as our bot. */
export const make = (token: Redacted.Redacted) =>
  Effect.map(
    HttpClient.HttpClient,
    HttpClient.mapRequest(
      flow(
        HttpClientRequest.prependUrl("https://discord.com/api/v10"),
        HttpClientRequest.setHeader(
          "authorization",
          `Bot ${Redacted.value(token)}`,
        ),
      ),
    ),
  );
