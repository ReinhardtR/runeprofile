import { Effect, Layer, Option, Schema } from "effect";
import { Query } from "effect/ui";

import { ActivityPage } from "./activity.ts";
import { Api, ApiUnavailable, ProfileError } from "./api.ts";
import { Hiscores } from "./hiscores.ts";
import { ItemAtlas } from "./item-atlas.ts";
import { Profile } from "./profile.ts";
import { SearchResult } from "./search-result.ts";

// Nothing refreshes by itself: the player reloads the page when they want to.
const options = {
  staleTime: "Infinity",
  refetchOnVisibility: false,
  refetchOnConnectivity: false,
} as const;

export class GetProfile extends Query.Service<GetProfile>()("GetProfile", {
  ...options,
  args: { username: Schema.String },
  success: Profile,
  error: ProfileError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* Api;
      return ({ username }) => api.profile(username);
    }),
  );
}

export class GetHiscores extends Query.Service<GetHiscores>()("GetHiscores", {
  ...options,
  args: { username: Schema.String, leaderboard: Schema.String },
  success: Hiscores,
  error: ApiUnavailable,
  server: false,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* Api;
      return (args) => api.hiscores(args);
    }),
  );
}

export class ListActivities extends Query.InfiniteService<ListActivities>()(
  "ListActivities",
  {
    ...options,
    args: { username: Schema.String, types: Schema.Array(Schema.String) },
    page: ActivityPage,
    items: (page) => page.activities,
    key: (activity) => activity.id ?? activity.createdAt,
    error: ApiUnavailable,
    cursor: Schema.String,
    next: (lastPage) => Option.fromNullOr(lastPage.nextCursor),
    server: false,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* Api;
      return (args, cursor) => api.activities({ ...args, cursor });
    }),
  );
}

export class SearchPlayers extends Query.Service<SearchPlayers>()(
  "SearchPlayers",
  {
    ...options,
    args: { query: Schema.String },
    success: Schema.Array(SearchResult),
    error: ApiUnavailable,
    server: false,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* Api;
      return ({ query }) => api.search(query);
    }),
  );
}

export class GetItemAtlas extends Query.Service<GetItemAtlas>()(
  "GetItemAtlas",
  {
    ...options,
    args: {},
    success: ItemAtlas,
    error: ApiUnavailable,
    server: false,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* Api;
      return () => api.itemAtlas;
    }),
  );
}

/** Icons for a component to draw items with. Too big to save in history. */
export const itemAtlasQuery = {
  query: GetItemAtlas,
  args: () => ({}),
  restore: false,
} as const;

export const queries = Layer.mergeAll(
  GetProfile.layer,
  GetHiscores.layer,
  ListActivities.layer,
  SearchPlayers.layer,
  GetItemAtlas.layer,
).pipe(Layer.provideMerge(Api.layer));
