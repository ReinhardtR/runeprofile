import { ByteSize, Effect, Schema } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { withCode } from "@runeprofile/contract/site/errors";

import { InvalidSignature } from "../platform/invalid-signature.ts";

export class UnknownInteraction extends Schema.TaggedError<UnknownInteraction>()(
  "UnknownInteraction",
  {
    message: Schema.String.pipe(
      Schema.withConstructorDefault(Effect.succeed("Unknown interaction.")),
    ),
  },
  { httpApiStatus: 400 },
) {}

/** For Discord itself. */
export class DiscordGroup extends HttpApiGroup.make("discord").add(
  // A few times what Discord sends.
  HttpApiEndpoint.post("interact", "/discord", {
    error: [withCode(InvalidSignature), withCode(UnknownInteraction)],
  }).annotate(HttpIncomingMessage.MaxBodySize, ByteSize.kibibytes(128)),
) {}
