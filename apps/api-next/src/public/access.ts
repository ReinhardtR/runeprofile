import { Context, Effect, Layer, Option, Redacted } from "effect";
import { Headers, HttpServerRequest } from "effect/http";
import { HttpApiMiddleware, HttpApiSecurity, OpenApi } from "effect/http-api";

import { RateLimiters } from "../platform/rate-limiters.ts";
import { RequestLog } from "../platform/request-log.ts";
import type { ApiKey } from "./api-keys-sql.ts";
import { ApiKeys } from "./api-keys.ts";
import { RateLimitExceeded, Unauthorized, withCode } from "./errors.ts";

/** None for a request without a key. */
export class CurrentApiKey extends Context.Service<
  CurrentApiKey,
  Option.Option<ApiKey>
>()("runeprofile/public/CurrentApiKey") {}

/** Cloudflare says who it is. The other header is there on a dev machine. */
const addressOf = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  Headers.get(headers, "cf-connecting-ip").pipe(
    Option.orElse(() =>
      Option.map(
        Headers.get(headers, "x-forwarded-for"),
        (list) => list.split(",")[0]?.trim() ?? "",
      ),
    ),
    Option.getOrElse(() => ""),
  );

export class ApiKeyAuth extends HttpApiMiddleware.Service<
  ApiKeyAuth,
  { provides: CurrentApiKey }
>()("runeprofile/public/ApiKeyAuth", {
  security: {
    apiKey: HttpApiSecurity.apiKey({ key: "X-API-Key" }).pipe(
      HttpApiSecurity.annotate(
        OpenApi.Description,
        "Optional API key. Without a key, requests are rate-limited to 30/min per IP. With a standard key, the limit is 120/min. Partner keys allow 600/min.",
      ),
    ),
  },
  error: [withCode(Unauthorized), withCode(RateLimitExceeded)],
}) {
  static readonly layer = Layer.effect(
    ApiKeyAuth,
    Effect.gen(function* () {
      const apiKeys = yield* ApiKeys;
      return ApiKeyAuth.of({
        apiKey: (answer, { credential }) =>
          Effect.gen(function* () {
            const key = Redacted.value(credential);
            if (key === "") {
              return yield* Effect.provideService(
                answer,
                CurrentApiKey,
                Option.none(),
              );
            }
            const log = yield* RequestLog;
            const request = yield* HttpServerRequest.HttpServerRequest;
            const found = yield* apiKeys.find(key, addressOf(request));
            if (Option.isNone(found)) {
              yield* log.add({ api_key_invalid: true });
              return yield* new Unauthorized({
                error: "Invalid or inactive API key",
              });
            }
            const { id, name, tier } = found.value;
            yield* log.add({
              api_key_id: id,
              api_key_name: name,
              api_key_tier: tier,
            });
            return yield* Effect.provideService(answer, CurrentApiKey, found);
          }),
      });
    }),
  );
}

export class RateLimits extends HttpApiMiddleware.Service<
  RateLimits,
  { requires: CurrentApiKey }
>()("runeprofile/public/RateLimits", {
  error: withCode(RateLimitExceeded),
}) {
  static readonly layer = Layer.effect(
    RateLimits,
    Effect.gen(function* () {
      const limiters = yield* RateLimiters;
      return RateLimits.of((answer) =>
        Effect.gen(function* () {
          const request = yield* HttpServerRequest.HttpServerRequest;
          const isAllowed = yield* Option.match(yield* CurrentApiKey, {
            onNone: () => limiters.allows("public", addressOf(request)),
            onSome: ({ id, tier }) =>
              limiters.allows(
                tier === "partner" ? "publicPartner" : "publicWithKey",
                id,
              ),
          });
          if (!isAllowed) {
            return yield* new RateLimitExceeded({ error: "Too many requests" });
          }
          return yield* answer;
        }),
      );
    }),
  );
}
