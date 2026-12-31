import { Effect, Layer } from "effect";

import { ContentSecurityPolicy } from "../access/gate.ts";
import { Login } from "../access/login.ts";
import { make } from "../main.ts";
import type { Bindings } from "../platform/env.ts";

/** Only for `vite dev`, where every binding is on this computer. */
const everyone = Layer.mergeAll(
  Layer.succeed(Login, Login.of({ verify: () => Effect.void })),
  // Vite adds scripts and styles of its own to the page.
  Layer.succeed(ContentSecurityPolicy, "frame-ancestors 'none'"),
);

let app: ReturnType<typeof make> | undefined;

export default {
  fetch: (
    request: Request,
    env: Bindings,
    work: Parameters<ReturnType<typeof make>["fetch"]>[1],
  ) => {
    app ??= make(env, { login: everyone });
    return app.fetch(request, work);
  },
};
