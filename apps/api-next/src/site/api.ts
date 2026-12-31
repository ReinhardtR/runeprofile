import { Effect, Layer, Schema } from "effect";
import { HttpServerRequest } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import { RateLimitExceeded, withCode } from "@runeprofile/contract/site/errors";
import { SiteApi } from "@runeprofile/contract/site/site-api";

import { ClanImagesGroup } from "../clans/clan-images-api.ts";
import { DiscordGroup } from "../discord/discord-api.ts";
import { SimulateGroup } from "../discord/simulate-api.ts";
import { ModelUploadGroup } from "../models/model-upload-api.ts";
import { ModelsGroup } from "../models/models-api.ts";
import { BodyLimit } from "../platform/body-limit.ts";
import { EdgeCache } from "../platform/edge-cache.ts";
import { Issues, answerFailures } from "../platform/failures.ts";
import { RateLimiters, addressOf } from "../platform/rate-limiters.ts";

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

/** Every letter that someone types is a search. */
export class SearchLimit extends HttpApiMiddleware.Service<SearchLimit>()(
  "runeprofile/site/SearchLimit",
  { error: withCode(RateLimitExceeded) },
) {
  static readonly layer = Layer.effect(
    SearchLimit,
    Effect.gen(function* () {
      const limiters = yield* RateLimiters;
      return SearchLimit.of((answer, { group, endpoint }) =>
        group.identifier === "profiles" && endpoint.identifier === "search"
          ? Effect.gen(function* () {
              const request = yield* HttpServerRequest.HttpServerRequest;
              return (yield* limiters.allows("search", addressOf(request)))
                ? yield* answer
                : yield* new RateLimitExceeded();
            })
          : answer,
      );
    }),
  );
}

/** A request goes through the middleware from the last to the first. */
export class Api extends SiteApi.add(
  ClanImagesGroup,
  ModelsGroup,
  ModelUploadGroup,
  DiscordGroup,
  SimulateGroup,
)
  .middleware(EdgeCache)
  .middleware(BodyLimit)
  .middleware(SearchLimit)
  .middleware(Failures) {}
