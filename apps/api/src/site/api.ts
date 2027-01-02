import { Context, Effect, Layer, Schema } from "effect";
import { HttpEffect, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiMiddleware } from "effect/http-api";

import {
  RateLimitPolicy,
  RefusesTooMany,
} from "@runeprofile/contract/rate-limit-policy";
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
import { addToLog } from "../platform/request-log.ts";
import { PatreonGroup } from "../supporters/patreon-api.ts";

const message = Schema.String.pipe(
  Schema.withConstructorDefault(
    Effect.succeed("Something unexpected went wrong."),
  ),
);

class UnexpectedError extends Schema.TaggedError<UnexpectedError>()(
  "UnexpectedError",
  { message },
  { httpApiStatus: 500 },
) {}

/**
 * Without a code, which tells the plugin that nothing was saved. It sends the
 * loot of a sync again then, and that would count twice.
 */
const MaybeSaved = Schema.Struct({ message }).annotate({ httpApiStatus: 500 });

export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/site/Failures",
  {
    error: [
      Issues.annotate({ httpApiStatus: 400 }),
      withCode(UnexpectedError),
      MaybeSaved,
    ],
  },
) {
  static readonly layer = Layer.succeed(
    Failures,
    answerFailures({
      invalid: Effect.fail,
      unexpected: ({ mayBeSaved }) =>
        mayBeSaved ? MaybeSaved.make({}) : new UnexpectedError(),
    }),
  );
}

/** An endpoint with a limit is annotated with its `RateLimitPolicy`. */
export class RateLimits extends HttpApiMiddleware.Service<RateLimits>()(
  "runeprofile/site/RateLimits",
  { error: withCode(RateLimitExceeded) },
) {
  static readonly layer = Layer.effect(
    RateLimits,
    Effect.gen(function* () {
      const limiters = yield* RateLimiters;
      return RateLimits.of((answer, { endpoint }) => {
        const limiter = Context.get(endpoint.annotations, RateLimitPolicy);
        if (limiter === null) return answer;
        return Effect.gen(function* () {
          const visitor = addressOf(yield* HttpServerRequest.HttpServerRequest);
          // Our own website, for a page that it makes for someone.
          if (visitor === "") return yield* answer;
          if (yield* limiters.allows(limiter, visitor)) return yield* answer;
          if (Context.get(endpoint.annotations, RefusesTooMany)) {
            return yield* new RateLimitExceeded();
          }
          yield* addToLog({ over_rate_limit: true });
          return yield* answer;
        });
      });
    }),
  );
}

const FOR_WHO_IS_LOGGED_IN = ["customize", "manageCompetitions"];

/** What is only for who is logged in, and the errors on the way there. */
export class NoStore extends HttpApiMiddleware.Service<NoStore>()(
  "runeprofile/site/NoStore",
) {
  static readonly layer = Layer.succeed(NoStore, (answer, { group }) =>
    FOR_WHO_IS_LOGGED_IN.includes(group.identifier)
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
