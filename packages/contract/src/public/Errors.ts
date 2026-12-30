import { Schema } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

import { Issues, withCode } from "../site/Errors.ts";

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

export class RateLimitExceeded extends Schema.TaggedError<RateLimitExceeded>()(
  "RATE_LIMIT_EXCEEDED",
  fields,
  { httpApiStatus: 429, description: "Rate limit exceeded" },
) {}

export class InternalError extends Schema.TaggedError<InternalError>()(
  "INTERNAL_ERROR",
  fields,
  { httpApiStatus: 500, description: "Internal server error" },
) {}

export const InvalidRequest = Schema.Struct({
  success: Schema.tag(false),
  error: Issues,
}).annotate({ httpApiStatus: 400, identifier: "InvalidRequest" });

/** Answers a request that is invalid, or that we failed on. */
export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/contract/public/Failures",
  { error: [InvalidRequest, withCode(InternalError)] },
) {}
