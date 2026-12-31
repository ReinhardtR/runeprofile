import { ByteSize, Cause, Context, Effect, Layer } from "effect";
import { HttpIncomingMessage, HttpServerError } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { RequestTooLarge, withCode } from "@runeprofile/contract/site/errors";

/**
 * Turning down a body can take over 400 times its size in memory, and a Worker
 * has 128 MB. So limits are a few times what is really sent, not more.
 */
const DEFAULT = ByteSize.kibibytes(32);

const isTooLarge = (defect: unknown) =>
  HttpServerError.isHttpServerError(defect) &&
  defect.reason._tag === "RequestParseError" &&
  defect.reason.reason === "BodyTooLarge";

/** An endpoint that needs more is annotated with its own `MaxBodySize`. */
export class BodyLimit extends HttpApiMiddleware.Service<BodyLimit>()(
  "runeprofile/BodyLimit",
  { error: withCode(RequestTooLarge) },
) {
  static readonly layer = Layer.succeed(BodyLimit, (answer, { endpoint }) =>
    answer.pipe(
      Effect.provideService(
        HttpIncomingMessage.MaxBodySize,
        // Not getOption: that gives Effect's own limit when there is none.
        Context.getOrUndefined(
          endpoint.annotations,
          HttpIncomingMessage.MaxBodySize,
        ) ?? DEFAULT,
      ),
      Effect.catchCauseIf(
        (cause) => isTooLarge(Cause.squash(cause)),
        () => Effect.fail(new RequestTooLarge()),
      ),
    ),
  );
}
