import { HttpRouter, HttpServerResponse } from "effect/http";

const notFound = HttpServerResponse.text("404 Not Found", { status: 404 });

/**
 * Without this, a path that doesn't exist gets an empty answer. HEAD isn't here:
 * it would win from the GET of a path that does exist.
 */
export const UnknownRoutes = HttpRouter.addAll(
  (["GET", "POST", "PUT", "PATCH", "DELETE"] as const).map((method) =>
    HttpRouter.route(method, "/*", notFound),
  ),
);
