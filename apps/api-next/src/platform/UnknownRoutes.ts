import { Effect } from "effect";
import { HttpRouter, HttpServerError, HttpServerResponse } from "effect/http";

const isUnknownRoute = (error: unknown) =>
  HttpServerError.isHttpServerError(error) &&
  error.reason._tag === "RouteNotFound";

/** Without this, a path that doesn't exist gets an empty answer. */
export const UnknownRoutes = HttpRouter.middleware(
  (answer) =>
    // oxlint-disable-next-line effecttsgo/catch-conditional-refail-to-catch-if -- the router hides the type of its errors, so there is nothing to narrow
    Effect.catch(answer, (error) =>
      isUnknownRoute(error)
        ? Effect.succeed(
            HttpServerResponse.text("404 Not Found", { status: 404 }),
          )
        : Effect.fail(error),
    ),
  { global: true },
);
