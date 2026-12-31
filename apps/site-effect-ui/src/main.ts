import { Layer } from "effect";
import { FetchHttpClient, HttpRouter } from "effect/http";
import { KeyValueStore } from "effect/persistence";

import { ApiUrl } from "./api/api-url.ts";
import { Retries } from "./api/retry-reads.ts";
import pages from "./server/pages.ts";

interface Env {
  readonly API: { readonly fetch: typeof globalThis.fetch };
}

const API_WORKER_URL = "https://runeprofile-api.internal";

const makePages = (env: Env) =>
  HttpRouter.toWebHandler(
    pages.pipe(
      Layer.provide([FetchHttpClient.layer, KeyValueStore.layerMemory]),
      Layer.provide(
        Layer.succeed(FetchHttpClient.Fetch, (input, init) =>
          env.API.fetch(input, init),
        ),
      ),
      Layer.provide([
        Layer.succeed(ApiUrl, API_WORKER_URL),
        Layer.succeed(Retries, 0),
      ]),
    ),
    { disableLogger: true },
  );

let web: ReturnType<typeof makePages> | undefined;

export default {
  fetch(request: Request, env: Env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      const target = url.pathname.slice("/api".length) + url.search;
      return env.API.fetch(
        new Request(new URL(target, API_WORKER_URL), request),
      );
    }
    web ??= makePages(env);
    return web.handler(request);
  },
};

// `vite build` runs these in Node to prerender pages, even when there are none.
export const handler = () =>
  Promise.resolve(new Response(null, { status: 404 }));
export const dispose = () => Promise.resolve();
export const prerender = () => Promise.resolve([]);
