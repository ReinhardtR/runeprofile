import { Context } from "effect";
import { HttpApiMiddleware, HttpApiSecurity, OpenApi } from "effect/http-api";

import { RateLimitExceeded, Unauthorized, withCode } from "./Errors.ts";

export interface ApiKey {
  readonly id: string;
  readonly name: string;
  readonly tier: string;
}

/** Null for a request without a key. */
export class CurrentApiKey extends Context.Service<
  CurrentApiKey,
  ApiKey | null
>()("runeprofile/contract/public/CurrentApiKey") {}

export class ApiKeys extends HttpApiMiddleware.Service<
  ApiKeys,
  { provides: CurrentApiKey }
>()("runeprofile/contract/public/ApiKeys", {
  security: {
    apiKey: HttpApiSecurity.apiKey({ key: "X-API-Key" }).pipe(
      HttpApiSecurity.annotate(
        OpenApi.Description,
        "Optional API key. Without a key, requests are rate-limited to 30/min per IP. With a standard key, the limit is 120/min. Partner keys allow 600/min.",
      ),
    ),
  },
  error: withCode(Unauthorized),
}) {}

export class RateLimits extends HttpApiMiddleware.Service<
  RateLimits,
  { requires: CurrentApiKey }
>()("runeprofile/contract/public/RateLimits", {
  error: withCode(RateLimitExceeded),
}) {}
