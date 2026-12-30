import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { RequestTooLarge, withCode } from "@runeprofile/contract/site/errors";

/** For Discord itself. */
export class DiscordGroup extends HttpApiGroup.make("discord").add(
  HttpApiEndpoint.get("status", "/discord", {
    success: Schema.String.pipe(HttpApiSchema.asText()),
  }),
  HttpApiEndpoint.post("interact", "/discord", {
    error: withCode(RequestTooLarge),
  }),
) {}
