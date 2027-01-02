import { Effect, Layer, Schema, SchemaTransformation } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { withCode } from "@runeprofile/contract/site/errors";

import { Issues, answerFailures } from "../platform/failures.ts";

const fields = { error: Schema.String };

/** The docs have one shape for every error, which people generate code from. */
const PublicError = Schema.Struct({
  ...fields,
  code: Schema.String,
}).annotate({ identifier: "Error" });

const asPublicError = <
  Failure extends Schema.Constraint & {
    readonly Encoded: typeof PublicError.Type;
  },
>(
  failure: Failure,
) =>
  PublicError.pipe(
    Schema.decodeTo(
      failure,
      SchemaTransformation.passthroughSubtype<
        typeof PublicError.Type,
        Failure["Encoded"]
      >(),
    ),
  );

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

class NotFound extends Schema.TaggedError<NotFound>()("NOT_FOUND", fields, {
  httpApiStatus: 404,
}) {}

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

const badRequest = asPublicError(withCode(BadRequest));
const encodedNotFound = asPublicError(withCode(NotFound));
export const unauthorized = asPublicError(withCode(Unauthorized));
export const rateLimitExceeded = asPublicError(withCode(RateLimitExceeded));
const internalError = asPublicError(withCode(InternalError));

/** For a route that looks something up, with when the docs say it's a 404. */
export const lookupErrors = (description: string) =>
  [badRequest, encodedNotFound.annotate({ description })] as const;

/**
 * Not in the docs: those have always said that every 400 is an `Error`, and
 * another shape would change the code people generate from them.
 */
const InvalidRequest = Schema.Struct({
  success: Schema.tag(false),
  error: Issues,
});
const invalidRequest = HttpServerResponse.schemaJson(InvalidRequest);

export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/public/Failures",
  { error: internalError },
) {
  static readonly layer = Layer.succeed(
    Failures,
    answerFailures({
      invalid: (error) =>
        invalidRequest(InvalidRequest.make({ error }), { status: 400 }).pipe(
          Effect.orDie,
        ),
      unexpected: () =>
        new InternalError({ error: "Something unexpected went wrong" }),
    }),
  );
}
