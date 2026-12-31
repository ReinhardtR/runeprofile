import { Cause, Effect, Layer, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Models } from "../api/models.ts";
import { SiteClient } from "../api/site-client.ts";
import { playerIn } from "../profile/queries.ts";

declare const caches: { readonly default: Cache };

const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400";

const notFound = HttpServerResponse.text("Not found", { status: 404 });

/** Drawing one takes long, so each is kept for a day where it was asked for. */
export const shareImageRoute = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const api = yield* SiteClient;
    const models = yield* Models;

    const makeImage = Effect.fn("makeImage")(function* (username: string) {
      const [profile, model, { drawShareImage }] = yield* Effect.all(
        [
          api.profiles.get({ params: { username } }),
          models
            .player(username)
            .pipe(Effect.orElseSucceed(() => Option.none<ArrayBuffer>())),
          // Not in the code every page starts with: it has the fonts in it.
          Effect.promise(() => import("./share-image.ts")),
        ],
        { concurrency: "unbounded" },
      );
      return yield* drawShareImage(profile, Option.getOrUndefined(model));
    });

    const respond = Effect.fnUntraced(function* (url: string) {
      const { file = "" } = yield* HttpRouter.params;
      const player = playerIn({ username: file.replace(/\.png$/, "") });
      if (Option.isNone(player)) return notFound;
      const image = yield* makeImage(player.value.username);
      const response = HttpServerResponse.uint8Array(image, {
        contentType: "image/png",
        headers: { "cache-control": CACHE_CONTROL },
      });
      // In development every change would seem to do nothing.
      if (!import.meta.env.DEV) {
        yield* Effect.promise(() =>
          caches.default.put(url, HttpServerResponse.toWeb(response)),
        );
      }
      return response;
    });

    yield* router.add(
      "GET",
      "/og/:file",
      Effect.gen(function* () {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const { url } = yield* HttpServerRequest.toWeb(request);
        const kept = yield* Effect.promise(() => caches.default.match(url));
        return kept ? HttpServerResponse.raw(kept) : yield* respond(url);
      }).pipe(
        Effect.catchTag("AccountNotFound", () => Effect.succeed(notFound)),
        Effect.catch((error) =>
          Effect.logError("No image to share", Cause.fail(error)).pipe(
            Effect.as(HttpServerResponse.empty({ status: 500 })),
          ),
        ),
      ),
    );
  }),
).pipe(Layer.provide([Models.layerWithoutCache, SiteClient.layer]));
