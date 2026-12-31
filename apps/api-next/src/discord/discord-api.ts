import { ByteSize, Schema } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

/** For Discord itself. */
export class DiscordGroup extends HttpApiGroup.make("discord").add(
  HttpApiEndpoint.get("status", "/discord", {
    success: Schema.String.pipe(HttpApiSchema.asText()),
  }),
  // A few times what Discord sends.
  HttpApiEndpoint.post("interact", "/discord").annotate(
    HttpIncomingMessage.MaxBodySize,
    ByteSize.kibibytes(128),
  ),
) {}
