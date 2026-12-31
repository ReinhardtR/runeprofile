import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";

import { Env } from "../platform/env.ts";

/** The browser's own code. It holds no data, but is behind the login too. */
export const Files = HttpRouter.use(
  Effect.fnUntraced(function* (router) {
    const { ASSETS } = yield* Env;
    yield* router.add(
      "GET",
      "/assets/*",
      Effect.fnUntraced(function* (request) {
        const original = yield* HttpServerRequest.toWeb(request);
        const file = yield* Effect.promise(() => ASSETS.fetch(original));
        const response = HttpServerResponse.fromWeb(file);
        return file.ok
          ? HttpServerResponse.setHeader(
              response,
              "cache-control",
              "private, max-age=31536000, immutable",
            )
          : response;
      }),
    );
  }),
);
