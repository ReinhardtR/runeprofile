import { ByteSize, Schema } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { PatreonError, withCode } from "@runeprofile/contract/site/errors";

import { InvalidSignature } from "../platform/invalid-signature.ts";

/** For Patreon itself: when a membership starts, changes or ends. */
export class PatreonGroup extends HttpApiGroup.make("patreon").add(
  // Many times what Patreon sends.
  HttpApiEndpoint.post("webhook", "/patreon/webhook", {
    success: Schema.Struct({ message: Schema.tag("Received") }),
    error: [withCode(InvalidSignature), withCode(PatreonError)],
  }).annotate(HttpIncomingMessage.MaxBodySize, ByteSize.kibibytes(128)),
) {}
