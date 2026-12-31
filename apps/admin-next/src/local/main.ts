import { Effect, Layer } from "effect";

import { ContentSecurityPolicy } from "../access/gate.ts";
import { Login } from "../access/login.ts";
import { make } from "../main.ts";
import type { Bindings } from "../platform/env.ts";

interface LocalBindings extends Bindings {
  readonly BUCKET: Bindings["BUCKET"] & {
    readonly put: (key: string, value: ArrayBuffer) => Promise<unknown>;
  };
  /** The one that `pnpm dev` runs next to this. */
  readonly LOCAL_API: Bindings["ASSETS"];
}

/** Only for `vite dev`, where every binding is on this computer. */
const everyone = Layer.mergeAll(
  Layer.succeed(Login, Login.of({ verify: () => Effect.void })),
  // Vite adds scripts and styles of its own to the page.
  Layer.succeed(ContentSecurityPolicy, "frame-ancestors 'none'"),
);

const start = (env: LocalBindings) => {
  globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    return request.url.startsWith(env.API_URL)
      ? env.LOCAL_API.fetch(request)
      : Promise.resolve(new Response(null, { status: 404 }));
  };
  return make(env, { login: everyone });
};

/** What scripts/made-up.ts puts there. */
const putFile = (env: LocalBindings, request: Request) => {
  const [, , kind, name = ""] = new URL(request.url).pathname.split("/");
  const key = decodeURIComponent(name);
  const isDone =
    kind === "kv"
      ? request.text().then((text) => env.KV.put(key, text))
      : request.arrayBuffer().then((bytes) => env.BUCKET.put(key, bytes));
  return isDone.then(() => new Response());
};

let app: ReturnType<typeof make> | undefined;

export default {
  fetch: (
    request: Request,
    env: LocalBindings,
    work: Parameters<ReturnType<typeof make>["fetch"]>[1],
  ) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/local/players") return env.LOCAL_API.fetch(request);
    if (pathname.startsWith("/local/")) return putFile(env, request);
    app ??= start(env);
    return app.fetch(request, work);
  },
};
