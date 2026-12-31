import { Clock, Context, Effect, Layer, Option, Ref, Schema } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";
import { Jwks } from "effect/jose";

const FRESH_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 30 * 1000;

interface Fetched {
  readonly url: string;
  readonly keys: Jwks.Jwks["Service"];
  readonly at: number;
}

export class AccessKeysUnavailable extends Schema.TaggedError<
  AccessKeysUnavailable,
  { readonly brand: unique symbol }
>()("AccessKeysUnavailable", {}) {}

/**
 * The keys Cloudflare Access signs with. `Jwks.layerRemote` shares one running
 * fetch between requests, and on Workers that fetch dies with the request that
 * started it, which would leave everyone else waiting. Here only keys that
 * arrived are shared.
 */
export class AccessKeys extends Context.Service<
  AccessKeys,
  {
    readonly forTeam: (
      teamDomain: string,
    ) => Effect.Effect<Jwks.Jwks["Service"], AccessKeysUnavailable>;
  }
>()("runeprofile/admin/AccessKeys") {
  static readonly layerNoDeps = Layer.effect(
    AccessKeys,
    Effect.gen(function* () {
      const http = HttpClient.filterStatus(
        yield* HttpClient.HttpClient,
        (status) => status === 200,
      );
      const latest = yield* Ref.make(Option.none<Fetched>());

      const fetch = Effect.fn("AccessKeys.fetch")(
        function* (url: string) {
          const response = yield* http.get(url);
          const keySet = yield* HttpClientResponse.schemaBodyJson(Jwks.KeySet)(
            response,
          );
          const fetched: Fetched = {
            url,
            keys: yield* Jwks.makeLocal(keySet),
            at: yield* Clock.currentTimeMillis,
          };
          yield* Ref.set(latest, Option.some(fetched));
          return fetched;
        },
        Effect.timeout("5 seconds"),
        Effect.mapError(() => new AccessKeysUnavailable()),
      );

      const cached = Effect.fnUntraced(function* (url: string, maxAge: number) {
        const now = yield* Clock.currentTimeMillis;
        const found = Option.filter(
          yield* Ref.get(latest),
          (keys) => keys.url === url && now - keys.at < maxAge,
        );
        return yield* Option.match(found, {
          onNone: () => fetch(url),
          onSome: Effect.succeed,
        });
      });

      return AccessKeys.of({
        forTeam: Effect.fn("AccessKeys.forTeam")(function* (teamDomain) {
          const url = `https://${teamDomain}/cdn-cgi/access/certs`;
          const { keys } = yield* cached(url, FRESH_MS);
          return Jwks.Jwks.of({
            resolve: (selection) =>
              keys.resolve(selection).pipe(
                Effect.catchIf(
                  (error) => error.reason._tag === "KeyNotFound",
                  (error) =>
                    cached(url, COOLDOWN_MS).pipe(
                      Effect.mapError(() => error),
                      Effect.flatMap((newer) => newer.keys.resolve(selection)),
                    ),
                ),
              ),
          });
        }),
      });
    }),
  );

  static readonly layer = this.layerNoDeps.pipe(
    Layer.provide(
      FetchHttpClient.layer.pipe(
        Layer.provide(
          Layer.succeed(FetchHttpClient.RequestInit, { redirect: "manual" }),
        ),
      ),
    ),
  );
}
