import { Context, Effect, Layer } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import { ApiUrl } from "./api/api-url.ts";
import { Retries } from "./api/retry-reads.ts";
import { loadEveryPart } from "./browser/lazy-part.ts";
import { AppRoute } from "./routes.ts";
import pages from "./server/pages.ts";

interface Env {
  readonly API: { readonly fetch: typeof globalThis.fetch };
}

const API_WORKER_URL = "https://runeprofile-api.internal";

const paths = new Set<string>(
  Object.values(AppRoute.routes).map(({ path }) => path),
);

const web = HttpRouter.toWebHandler(
  pages.pipe(
    Layer.provide([
      FetchHttpClient.layer,
      KeyValueStore.layerMemory,
      Layer.succeed(ApiUrl, API_WORKER_URL),
      Layer.succeed(Retries, 0),
    ]),
  ),
  { disableLogger: true },
);

await Promise.all([web.ready(), Effect.runPromise(loadEveryPart)]);

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const target = url.pathname.slice("/api".length) + url.search;
      return env.API.fetch(
        new Request(new URL(target, API_WORKER_URL), request),
      );
    }
    // Names in an address can have capitals, so `/Info/Guide` has to work too.
    const path = url.pathname.toLowerCase();
    if (path !== url.pathname && paths.has(path)) {
      return Response.redirect(new URL(path + url.search, url), 301);
    }
    return web.handler(
      request,
      Context.make(FetchHttpClient.Fetch, (input, init) =>
        env.API.fetch(input, init),
      ),
    );
  },
};

// `vite build` runs these in Node to prerender pages, even when there are none.
export const handler = () =>
  Promise.resolve(new Response(null, { status: 404 }));
export const dispose = () => Promise.resolve();
export const prerender = () => Promise.resolve([]);
