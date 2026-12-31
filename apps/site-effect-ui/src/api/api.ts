import defaultModelUrl from "#assets/default-player-model.glb?url";
import { Context, Effect, Layer, Option, Schema } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { ActivityPage } from "./activity.ts";
import { Hiscores } from "./hiscores.ts";
import { ItemAtlas } from "./item-atlas.ts";
import { Profile } from "./profile.ts";
import { SearchResult } from "./search-result.ts";

export class AccountNotFound extends Schema.TaggedError<
  AccountNotFound,
  { readonly brand: unique symbol }
>()("AccountNotFound", {}) {}

export class ApiUnavailable extends Schema.TaggedError<
  ApiUnavailable,
  { readonly brand: unique symbol }
>()("ApiUnavailable", {}) {}

export const ProfileError = Schema.Union([AccountNotFound, ApiUnavailable]);

const ErrorBody = Schema.Struct({ code: Schema.String });

/** The site's own `/api` in the browser, the API worker itself on the server. */
export const ApiUrl = Context.Reference<string>("runeprofile/web/ApiUrl", {
  defaultValue: () => "/api",
});

const ITEM_ATLAS_URL = "https://cdn.runeprofile.com/clog-atlas.json";

const ACTIVITIES_PER_PAGE = 20;

const path = (username: string) => encodeURIComponent(username);

export class Api extends Context.Service<
  Api,
  {
    readonly profile: (
      username: string,
    ) => Effect.Effect<Profile, AccountNotFound | ApiUnavailable>;
    readonly playerModel: (
      username: string,
    ) => Effect.Effect<Option.Option<ArrayBuffer>, ApiUnavailable>;
    readonly petModel: (
      username: string,
    ) => Effect.Effect<Option.Option<ArrayBuffer>, ApiUnavailable>;
    /** For players whose own model isn't there. */
    readonly defaultModel: Effect.Effect<ArrayBuffer, ApiUnavailable>;
    readonly hiscores: (options: {
      readonly username: string;
      readonly leaderboard: string;
    }) => Effect.Effect<Hiscores, ApiUnavailable>;
    readonly activities: (options: {
      readonly username: string;
      readonly types: ReadonlyArray<string>;
      readonly cursor: Option.Option<string>;
    }) => Effect.Effect<ActivityPage, ApiUnavailable>;
    readonly search: (
      query: string,
    ) => Effect.Effect<ReadonlyArray<SearchResult>, ApiUnavailable>;
    readonly itemAtlas: Effect.Effect<ItemAtlas, ApiUnavailable>;
  }
>()("runeprofile/web/Api") {
  static readonly layer = Layer.effect(
    Api,
    Effect.gen(function* () {
      const url = yield* ApiUrl;
      // The CDN refuses requests with the tracing headers Effect adds.
      const cdn = (yield* HttpClient.HttpClient).pipe(
        HttpClient.transformResponse(
          Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        ),
      );
      const http = cdn.pipe(
        HttpClient.mapRequest(HttpClientRequest.prependUrl(url)),
      );
      const ok = http.pipe(HttpClient.filterStatusOk);

      const unavailable = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
        effect.pipe(
          Effect.tapError((error) => Effect.logError("API failed", error)),
          Effect.mapError(() => new ApiUnavailable()),
        );

      const profile = Effect.fn("Api.profile")(function* (username: string) {
        const response = yield* http
          .get(`/profiles/${path(username)}`)
          .pipe(unavailable);
        if (response.status >= 400) {
          const { code } =
            yield* HttpClientResponse.schemaBodyJson(ErrorBody)(response).pipe(
              unavailable,
            );
          return yield* code === "AccountNotFound"
            ? new AccountNotFound()
            : new ApiUnavailable();
        }
        return yield* HttpClientResponse.schemaBodyJson(Profile)(response).pipe(
          unavailable,
        );
      });

      const model = Effect.fnUntraced(function* (url: string) {
        const response = yield* http.get(url);
        if (response.status === 204 || response.status === 404) {
          return Option.none<ArrayBuffer>();
        }
        const bytes = yield* HttpClientResponse.filterStatusOk(response).pipe(
          Effect.flatMap((response) => response.arrayBuffer),
        );
        return Option.some(bytes);
      }, unavailable);

      const playerModel = Effect.fn("Api.playerModel")((username: string) =>
        model(`/profiles/models/${path(username)}`),
      );

      const petModel = Effect.fn("Api.petModel")((username: string) =>
        model(`/profiles/models/${path(username)}/pet`),
      );

      const defaultModel = cdn.get(defaultModelUrl).pipe(
        Effect.flatMap(HttpClientResponse.filterStatusOk),
        Effect.flatMap((response) => response.arrayBuffer),
        unavailable,
        Effect.withSpan("Api.defaultModel"),
      );

      const hiscores = Effect.fn("Api.hiscores")(function* (options: {
        readonly username: string;
        readonly leaderboard: string;
      }) {
        const response = yield* ok.get(
          `/hiscores/${options.leaderboard}/${path(options.username)}`,
        );
        return yield* HttpClientResponse.schemaBodyJson(Hiscores)(response);
      }, unavailable);

      const activities = Effect.fn("Api.activities")(function* (options: {
        readonly username: string;
        readonly types: ReadonlyArray<string>;
        readonly cursor: Option.Option<string>;
      }) {
        const response = yield* ok.get(
          `/profiles/${path(options.username)}/activities`,
          {
            urlParams: {
              limit: ACTIVITIES_PER_PAGE,
              cursor: Option.getOrUndefined(options.cursor),
              activityTypes: options.types.join(",") || undefined,
            },
          },
        );
        return yield* HttpClientResponse.schemaBodyJson(ActivityPage)(response);
      }, unavailable);

      const search = Effect.fn("Api.search")(function* (query: string) {
        const response = yield* ok.get("/profiles", {
          urlParams: { q: query },
        });
        return yield* HttpClientResponse.schemaBodyJson(
          Schema.Array(SearchResult),
        )(response);
      }, unavailable);

      const itemAtlas = cdn
        .get(ITEM_ATLAS_URL)
        .pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(ItemAtlas)),
          unavailable,
          Effect.withSpan("Api.itemAtlas"),
        );

      return Api.of({
        profile,
        playerModel,
        petModel,
        defaultModel,
        hiscores,
        activities,
        search,
        itemAtlas,
      });
    }),
  );
}
