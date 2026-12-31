import { Effect, Layer, Schema } from "effect";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";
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
import { PatreonGroup } from "../supporters/patreon-api.ts";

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

/** Those that log someone in, or ask something of Patreon or our storage. */
const CUSTOMIZE_LIMITED = new Set([
  "link",
  "logIn",
  "startPatreon",
  "finishPatreon",
  "replacePatreon",
  "saveClan",
]);

const limiterOf = (group: string, endpoint: string) => {
  // Every letter that someone types is a search.
  if (group === "profiles" && endpoint === "search") return "search";
  return group === "customize" && CUSTOMIZE_LIMITED.has(endpoint)
    ? "customize"
    : null;
};

export class RateLimits extends HttpApiMiddleware.Service<RateLimits>()(
  "runeprofile/site/RateLimits",
  { error: withCode(RateLimitExceeded) },
) {
  static readonly layer = Layer.effect(
    RateLimits,
    Effect.gen(function* () {
      const limiters = yield* RateLimiters;
      return RateLimits.of((answer, { group, endpoint }) => {
        const limiter = limiterOf(group.identifier, endpoint.identifier);
        if (limiter === null) return answer;
        return Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          return (yield* limiters.allows(limiter, addressOf(request)))
            ? yield* answer
            : yield* new RateLimitExceeded();
        });
      });
    }),
  );
}

/** What is only for who is logged in, and the errors on the way there. */
export class NoStore extends HttpApiMiddleware.Service<NoStore>()(
  "runeprofile/site/NoStore",
) {
  static readonly layer = Layer.succeed(NoStore, (answer, { group }) =>
    group.identifier === "customize"
      ? HttpEffect.withPreResponseHandler(answer, (_, response) =>
          Effect.succeed(
            HttpServerResponse.setHeader(response, "cache-control", "no-store"),
          ),
        )
      : answer,
  );
}

/** A request goes through the middleware from the last to the first. */
export class Api extends SiteApi.add(
  ClanImagesGroup,
  ModelsGroup,
  ModelUploadGroup,
  DiscordGroup,
  SimulateGroup,
  PatreonGroup,
)
  .middleware(EdgeCache)
  .middleware(BodyLimit)
  .middleware(RateLimits)
  .middleware(Failures)
  .middleware(NoStore) {}
