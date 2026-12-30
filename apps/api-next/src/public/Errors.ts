import { Layer, Schema } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

import { withCode } from "@runeprofile/contract/site/Errors";

import { Issues, answerFailures } from "../platform/Failures.ts";

export { withCode };

const fields = { error: Schema.String };

export class BadRequest extends Schema.TaggedError<BadRequest>()(
  "BAD_REQUEST",
  fields,
  {
    httpApiStatus: 400,
    description: "Validation error (invalid parameters or query)",
  },
) {}

export class Unauthorized extends Schema.TaggedError<Unauthorized>()(
  "UNAUTHORIZED",
  fields,
  { httpApiStatus: 401, description: "Invalid or inactive API key" },
) {}

export class NotFound extends Schema.TaggedError<NotFound>()(
  "NOT_FOUND",
  fields,
  { httpApiStatus: 404, description: "Resource not found" },
) {}

export const notFound = (what: string) => () =>
  new NotFound({ error: `${what} not found` });
export const invalidCursor = () => new BadRequest({ error: "Invalid cursor" });

export class RateLimitExceeded extends Schema.TaggedError<RateLimitExceeded>()(
  "RATE_LIMIT_EXCEEDED",
  fields,
  { httpApiStatus: 429, description: "Rate limit exceeded" },
) {}

class InternalError extends Schema.TaggedError<InternalError>()(
  "INTERNAL_ERROR",
  fields,
  { httpApiStatus: 500, description: "Internal server error" },
) {}

const InvalidRequest = Schema.Struct({
  success: Schema.tag(false),
  error: Issues,
}).annotate({ httpApiStatus: 400, identifier: "InvalidRequest" });

export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/public/Failures",
  {
    error: [InvalidRequest, withCode(InternalError)],
  },
) {
  static readonly layer = Layer.succeed(
    Failures,
    answerFailures({
      invalid: (error) => InvalidRequest.make({ error }),
      unexpected: () =>
        new InternalError({ error: "Something unexpected went wrong" }),
    }),
  );
}
