import { Effect, Schema } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import type { AsyncResult } from "effect/reactivity";
import { Query } from "effect/ui";

import { retryReads } from "./retry-reads.ts";

/** Every collection log icon on one image, and where each icon is on it. */
export const ItemAtlas = Schema.Struct({
  atlas: Schema.String,
  cellWidth: Schema.Finite,
  cellHeight: Schema.Finite,
  icons: Schema.Record(
    Schema.String,
    Schema.Tuple([Schema.Finite, Schema.Finite]),
  ),
});
export interface ItemAtlas extends Schema.Schema.Type<typeof ItemAtlas> {}

export class ItemAtlasUnavailable extends Schema.TaggedError<ItemAtlasUnavailable>()(
  "ItemAtlasUnavailable",
  {},
) {}

export class GetItemAtlas extends Query.Service<GetItemAtlas>()(
  "GetItemAtlas",
  {
    args: {},
    success: ItemAtlas,
    error: ItemAtlasUnavailable,
    staleTime: "Infinity",
    idleTimeToLive: "Infinity",
    refetchOnVisibility: false,
    refetchOnConnectivity: false,
    server: false,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const http = (yield* HttpClient.HttpClient).pipe(
        HttpClient.timeout("30 seconds"),
        retryReads(1),
        HttpClient.filterStatusOk,
        // The CDN refuses requests with the tracing headers Effect adds.
        HttpClient.transformResponse(
          Effect.provideService(HttpClient.TracerPropagationEnabled, false),
        ),
      );
      return () =>
        http.get("https://cdn.runeprofile.com/clog-atlas.json").pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(ItemAtlas)),
          Effect.tapError((error) =>
            Effect.logError("No image with the item icons", error),
          ),
          Effect.mapError(() => new ItemAtlasUnavailable()),
        );
    }),
  );
}

/** Icons for a component to draw items with. Too big to save in history. */
export const itemAtlasQuery = {
  query: GetItemAtlas,
  args: () => ({}),
  restore: false,
} as const;

export type ItemAtlasResult = AsyncResult.AsyncResult<
  ItemAtlas,
  ItemAtlasUnavailable
>;
