import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

/** For tests, on top of ApiFake: answers some requests, and leaves the rest. */
export const FakeAnswers = (
  answer: (url: URL) => Effect.Effect<Response> | undefined,
) =>
  Layer.effect(
    HttpClient.HttpClient,
    Effect.map(HttpClient.HttpClient, (api) =>
      HttpClient.make((request, url) => {
        const own = answer(url);
        return own
          ? Effect.map(own, (response) =>
              HttpClientResponse.fromWeb(request, response),
            )
          : api.execute(request);
      }),
    ),
  );
