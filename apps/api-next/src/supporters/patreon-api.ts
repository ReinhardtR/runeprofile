import { ByteSize, Effect, Schema } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { PatreonError, withCode } from "@runeprofile/contract/site/errors";

export class InvalidSignature extends Schema.TaggedError<InvalidSignature>()(
  "InvalidSignature",
  {
    message: Schema.String.pipe(
      Schema.withConstructorDefault(Effect.succeed("Invalid signature.")),
    ),
  },
  { httpApiStatus: 401 },
) {}

/** For Patreon itself: when a membership starts, changes or ends. */
export class PatreonGroup extends HttpApiGroup.make("patreon").add(
  // Many times what Patreon sends.
  HttpApiEndpoint.post("webhook", "/patreon/webhook", {
    success: Schema.Struct({ message: Schema.tag("Received") }),
    error: [withCode(InvalidSignature), withCode(PatreonError)],
  }).annotate(HttpIncomingMessage.MaxBodySize, ByteSize.kibibytes(128)),
) {}
