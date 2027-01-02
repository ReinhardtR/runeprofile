import defaultModelUrl from "#assets/default-player-model.glb?url";
import { Cache, Context, Effect, Exit, Layer, Option } from "effect";
import {
  HttpClient,
  type HttpClientError,
  HttpClientResponse,
} from "effect/http";

import { ApiUrl } from "./api-url.ts";

type Model = Effect.Effect<
  Option.Option<ArrayBuffer>,
  HttpClientError.HttpClientError
>;

type ModelAt = (path: string) => Model;

/** A model is about 100 KB, so only the latest few are kept. */
const KEPT = 24;

const keepLatest = (modelAt: ModelAt) =>
  // oxlint-disable-next-line eslint/no-restricted-properties -- For the browser
  Cache.makeWith(modelAt, {
    capacity: KEPT,
    // Short, so a player who has synced since doesn't show in old gear.
    timeToLive: Exit.match({
      onSuccess: () => "1 minute",
      onFailure: () => 0,
    }),
  }).pipe(
    Effect.map(
      (models): ModelAt =>
        (path) =>
          Cache.get(models, path),
    ),
  );

const makeModels = Effect.fnUntraced(function* (
  keep: (modelAt: ModelAt) => Effect.Effect<ModelAt>,
) {
  const url = yield* ApiUrl;
  const http = (yield* HttpClient.HttpClient).pipe(
    HttpClient.timeout("30 seconds"),
  );
  const modelAt = yield* keep(
    Effect.fnUntraced(function* (path) {
      // Not while the page is still starting.
      yield* Effect.yieldNow;
      const response = yield* http.get(`${url}/profiles/models/${path}`);
      if (response.status === 204 || response.status === 404) {
        return Option.none<ArrayBuffer>();
      }
      const ok = yield* HttpClientResponse.filterStatusOk(response);
      return Option.some(yield* ok.arrayBuffer);
    }),
  );
  return Models.of({
    player: Effect.fn("Models.player")((username) =>
      modelAt(encodeURIComponent(username)),
    ),
    pet: Effect.fn("Models.pet")((username) =>
      modelAt(`${encodeURIComponent(username)}/pet`),
    ),
    fallback: http.get(defaultModelUrl).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.arrayBuffer),
      Effect.withSpan("Models.fallback"),
    ),
  });
});

/** The 3D models. They are files, so the contract of the API leaves them out. */
export class Models extends Context.Service<
  Models,
  {
    readonly player: (username: string) => Model;
    readonly pet: (username: string) => Model;
    /** For players whose own model isn't there. */
    readonly fallback: Effect.Effect<
      ArrayBuffer,
      HttpClientError.HttpClientError
    >;
  }
>()("runeprofile/site/Models") {
  static readonly layer = Layer.effect(Models, makeModels(keepLatest));

  /** For the server, where a request can't wait for what another one loads. */
  static readonly layerWithoutCache = Layer.effect(
    Models,
    makeModels(Effect.succeed),
  );
}
