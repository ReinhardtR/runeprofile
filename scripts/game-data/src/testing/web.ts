import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

/** Answers every request itself, and remembers which there were. */
export const makeTestWeb = (answer: (url: URL, count: number) => Response) => {
  const requests: Array<URL> = [];
  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        requests.push(url);
        return HttpClientResponse.fromWeb(
          request,
          answer(url, requests.length),
        );
      }),
    ),
  );
  return { layer, requests };
};
