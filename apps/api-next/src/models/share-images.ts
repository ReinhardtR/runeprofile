import { Config, Context, Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { runInBackground } from "../platform/background.ts";
import { SITE } from "../platform/site.ts";

/**
 * The images of players that show when someone shares a link. The website
 * draws them, and Cloudflare keeps them for a day. Old numbers on them are fine
 * for that long, an old look isn't.
 */
export class ShareImages extends Context.Service<
  ShareImages,
  {
    /**
     * Everywhere, after the answer. Through Cloudflare's API, as a Worker can
     * only change the cache of the data center that it runs in.
     */
    readonly purge: (username: string) => Effect.Effect<void>;
  }
>()("runeprofile/ShareImages") {
  static readonly layer = Layer.effect(
    ShareImages,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      // There is nothing to purge on your own computer, so no token either.
      const zone = yield* Config.option(Config.String("CLOUDFLARE_ZONE_ID"));
      const token = yield* Config.option(
        Config.Redacted("CLOUDFLARE_API_TOKEN"),
      );
      return ShareImages.of({
        purge: Effect.fn("ShareImages.purge")(function* (username) {
          if (Option.isNone(zone) || Option.isNone(token)) return;
          if (Redacted.value(token.value) === "") return;
          // Nobody shares a name that we made up.
          if (isPlaceholderUsername(username)) return;
          const image = `${SITE}/og/${encodeURIComponent(username)}`;
          const request = HttpClientRequest.post(
            `https://api.cloudflare.com/client/v4/zones/${zone.value}/purge_cache`,
          ).pipe(
            HttpClientRequest.bearerToken(token.value),
            HttpClientRequest.bodyJsonUnsafe({
              files: [`${image}.png`, image],
            }),
          );
          yield* runInBackground(
            "Purging a share image",
            Effect.flatMap(
              httpClient.execute(request),
              HttpClientResponse.filterStatusOk,
            ),
          );
        }),
      });
    }),
  );
}
