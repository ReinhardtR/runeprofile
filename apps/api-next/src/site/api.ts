import { Effect, Layer, Schema } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

import { withCode } from "@runeprofile/contract/site/errors";
import { SiteApi } from "@runeprofile/contract/site/site-api";

import { ClanImagesGroup } from "../clans/clan-images-api.ts";
import { DiscordGroup } from "../discord/discord-api.ts";
import { SimulateGroup } from "../discord/simulate-api.ts";
import { ModelUploadGroup } from "../models/model-upload-api.ts";
import { BodyLimit } from "../platform/body-limit.ts";
import { EdgeCache } from "../platform/edge-cache.ts";
import { Issues, answerFailures } from "../platform/failures.ts";

class UnexpectedError extends Schema.TaggedError<UnexpectedError>()(
  "UnexpectedError",
  {
    message: Schema.String.pipe(
      Schema.withConstructorDefault(
        Effect.succeed("Something unexpected went wrong."),
      ),
    ),
  },
  { httpApiStatus: 500 },
) {}

export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/site/Failures",
  {
    error: [Issues.annotate({ httpApiStatus: 400 }), withCode(UnexpectedError)],
  },
) {
  static readonly layer = Layer.succeed(
    Failures,
    answerFailures({
      invalid: (issues) => issues,
      unexpected: () => new UnexpectedError(),
    }),
  );
}

/** A request goes through the middleware from the last to the first. */
export class Api extends SiteApi.add(
  ClanImagesGroup,
  ModelUploadGroup,
  DiscordGroup,
  SimulateGroup,
)
  .middleware(EdgeCache)
  .middleware(BodyLimit)
  .middleware(Failures) {}
