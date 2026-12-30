import { Cause, Context, Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/CachePolicy";

import { Background } from "./Background.ts";
import { RequestLog } from "./RequestLog.ts";

/** Cloudflare's caches in the data center that handles the request. */
export class Caches extends Context.Service<
  Caches,
  Pick<CacheStorage, "open">
>()("runeprofile/Caches") {}

/** Not for errors, and an endpoint that sets its own knows better. */
const withControl =
  (control: string) => (response: HttpServerResponse.HttpServerResponse) =>
    response.status >= 400 || "cache-control" in response.headers
      ? response
      : HttpServerResponse.setHeader(response, "cache-control", control);

/**
 * Answers from Cloudflare's cache when an endpoint has a `CachePolicy`. A cache
 * that doesn't work never fails a request.
 */
export class EdgeCache extends HttpApiMiddleware.Service<EdgeCache>()(
  "runeprofile/EdgeCache",
) {
  static readonly layer = Layer.effect(
    EdgeCache,
    Effect.gen(function* () {
      const caches = yield* Caches;
      return EdgeCache.of((answer, { endpoint }) => {
        const policy = Context.get(endpoint.annotations, CachePolicy);
        if (policy === null) return answer;

        return Effect.gen(function* () {
          const background = yield* Background;
          const log = yield* RequestLog;
          const { method, originalUrl: url } =
            yield* HttpServerRequest.HttpServerRequest;
          if (method !== "GET") return yield* answer;
          const { cache: name } = policy;
          if (name === null)
            return yield* Effect.map(answer, withControl(policy.control));
          const open = Effect.tryPromise(() => caches.open(name));

          const cached = yield* open.pipe(
            Effect.flatMap((cache) =>
              Effect.tryPromise(() => cache.match(url)),
            ),
            Effect.timeout("2 seconds"),
            Effect.catch((error) =>
              Effect.logError(
                "Reading the edge cache failed",
                Cause.fail(error),
              ),
            ),
          );
          if (cached) {
            // Cloudflare looks at the visitor's own headers, so it can say that
            // nothing changed. That answer may not have a body.
            const isUnchanged = cached.status === 304;
            yield* log.add({
              cache_status: isUnchanged ? "revalidated" : "hit",
            });
            return isUnchanged
              ? HttpServerResponse.empty({
                  status: 304,
                  headers: cached.headers,
                })
              : HttpServerResponse.fromWeb(cached, { raw: true });
          }

          yield* log.add({ cache_status: "miss" });
          const response = withControl(policy.control)(yield* answer);
          if (response.status !== 200) return response;

          const web = HttpServerResponse.toWeb(response);
          const copy = web.clone();
          yield* background.run(
            "Writing to the edge cache",
            Effect.flatMap(open, (cache) =>
              Effect.tryPromise(() => cache.put(url, copy)),
            ),
          );
          return HttpServerResponse.fromWeb(web, { raw: true });
        });
      });
    }),
  );
}
