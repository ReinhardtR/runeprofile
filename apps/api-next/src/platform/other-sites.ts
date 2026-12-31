import { Context, type Duration, Effect, Layer, Option, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";

/** For whatever went wrong: down, slow, or an answer that makes no sense. */
export class SiteUnavailable extends Schema.TaggedError<SiteUnavailable>()(
  "SiteUnavailable",
  { cause: Schema.Defect() },
) {}

const TIME_LIMIT = "4 seconds";

interface GetOptions {
  readonly timeLimit: Duration.Input;
}

/**
 * Requests share the answers, so looking up a name often can't flood a site.
 * Not that a name isn't there: Cloudflare would keep that for 3 minutes, while
 * a new player can appear at any moment.
 */
const requestInit: RequestInit = {
  cf: {
    cacheEverything: true,
    cacheTtlByStatus: { "200-299": 300, "300-599": -1 },
  },
};

/** Wise Old Man asks for a way to contact us. */
const headers = { "User-Agent": "RuneProfile (https://runeprofile.com)" };

/** Without the headers of our own traces, which are nobody else's business. */
export const httpClientLayer = FetchHttpClient.layer.pipe(
  Layer.provideMerge(Layer.succeed(HttpClient.TracerPropagationEnabled, false)),
);

/** Sites that know something about players. */
export class OtherSites extends Context.Service<
  OtherSites,
  {
    /** None when the site has nothing there. */
    readonly get: <A, I>(
      url: string,
      schema: Schema.Codec<A, I>,
      options?: GetOptions,
    ) => Effect.Effect<Option.Option<A>, SiteUnavailable>;
  }
>()("runeprofile/OtherSites") {
  static readonly layer = Layer.effect(
    OtherSites,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      return OtherSites.of({
        get: Effect.fn("OtherSites.get")(
          <A, I>(
            url: string,
            schema: Schema.Codec<A, I>,
            { timeLimit }: GetOptions = { timeLimit: TIME_LIMIT },
          ) =>
            httpClient.get(url, { headers }).pipe(
              Effect.flatMap((response) =>
                response.status === 404
                  ? Effect.succeedNone
                  : HttpClientResponse.filterStatusOk(response).pipe(
                      Effect.flatMap(HttpClientResponse.schemaBodyJson(schema)),
                      Effect.asSome,
                    ),
              ),
              Effect.timeout(timeLimit),
              Effect.mapError((cause) => new SiteUnavailable({ cause })),
              Effect.provideService(FetchHttpClient.RequestInit, requestInit),
            ),
        ),
      });
    }),
  );
}
