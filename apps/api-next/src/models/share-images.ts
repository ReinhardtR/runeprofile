import { Config, Context, Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

const SITE = "https://runeprofile.com";

/**
 * The pictures of players that show when someone shares a link. The website
 * draws them, and Cloudflare keeps them for a day. Old numbers on them are fine
 * for that long, an old look isn't.
 */
export class ShareImages extends Context.Service<
  ShareImages,
  {
    /**
     * Everywhere. Through Cloudflare's API, as a Worker can only change the
     * cache of the data center that it runs in.
     */
    readonly purge: (
      username: string,
    ) => Effect.Effect<void, Effect.Error<ReturnType<typeof purgeFiles>>>;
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
          const image = `${SITE}/og/${encodeURIComponent(username)}`;
          yield* purgeFiles(httpClient, zone.value, token.value, [
            `${image}.png`,
            image,
          ]);
        }),
      });
    }),
  );
}

const purgeFiles = (
  httpClient: HttpClient.HttpClient,
  zone: string,
  token: Redacted.Redacted,
  files: ReadonlyArray<string>,
) =>
  HttpClientRequest.post(
    `https://api.cloudflare.com/client/v4/zones/${zone}/purge_cache`,
  ).pipe(
    HttpClientRequest.bearerToken(token),
    HttpClientRequest.bodyJsonUnsafe({ files }),
    httpClient.execute,
    Effect.flatMap(HttpClientResponse.filterStatusOk),
  );
