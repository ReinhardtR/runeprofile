import { Cause, Context, Effect, Layer } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";

import { runInBackground } from "./background.ts";
import { addToLog } from "./request-log.ts";

/** Cloudflare's caches in the data center that handles the request. */
export class Caches extends Context.Service<
  Caches,
  Pick<CacheStorage, "open">
>()("runeprofile/Caches") {}

/**
 * Only for a cache that hangs. The clock runs too while the worker is behind,
 * and then a shorter limit sends everyone past a cache that works. That is so
 * much more work that the worker never catches up.
 */
const READ_LIMIT = "10 seconds";

/** An endpoint that sets its own knows better. Errors don't get here. */
const withControl =
  (control: string) => (response: HttpServerResponse.HttpServerResponse) =>
    "cache-control" in response.headers
      ? response
      : HttpServerResponse.setHeader(response, "cache-control", control);

/** What an answer is kept under. */
const keyOf = (address: string, query?: ReadonlyArray<string>) => {
  if (query === undefined) return address;
  const url = new URL(address);
  const params = [...url.searchParams].filter(([name]) => query.includes(name));
  url.search = new URLSearchParams(params).toString();
  return url.href;
};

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
          const { method, originalUrl } =
            yield* HttpServerRequest.HttpServerRequest;
          const { cache: name } = policy;
          if (name === null || method !== "GET") {
            return yield* Effect.map(answer, withControl(policy.control));
          }
          const key = keyOf(originalUrl, policy.query);
          const open = Effect.tryPromise(() => caches.open(name));

          const cached = yield* open.pipe(
            Effect.flatMap((cache) =>
              Effect.tryPromise(() => cache.match(key)),
            ),
            Effect.timeout(READ_LIMIT),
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
            yield* addToLog({
              cache_status: isUnchanged ? "revalidated" : "hit",
            });
            return isUnchanged
              ? HttpServerResponse.empty({
                  status: 304,
                  headers: cached.headers,
                })
              : HttpServerResponse.fromWeb(cached, { raw: true });
          }

          yield* addToLog({ cache_status: "miss" });
          const response = withControl(policy.control)(yield* answer);
          if (response.status !== 200) return response;

          const web = HttpServerResponse.toWeb(response);
          const copy = web.clone();
          yield* runInBackground(
            "Writing to the edge cache",
            Effect.flatMap(open, (cache) =>
              Effect.tryPromise(() => cache.put(key, copy)),
            ),
          );
          return HttpServerResponse.fromWeb(web, { raw: true });
        });
      });
    }),
  );
}
