import { Cause, Context, Effect } from "effect";
import { HttpEffect, HttpRouter, HttpServerResponse } from "effect/http";

import { checkAccess } from "./check-access.ts";
import { Login } from "./login.ts";

/** Only our own files and our own API. */
export const ContentSecurityPolicy = Context.Reference<string>(
  "runeprofile/admin/ContentSecurityPolicy",
  {
    defaultValue: () =>
      [
        "default-src 'none'",
        "script-src 'self'",
        "style-src 'self'",
        "style-src-attr 'unsafe-inline'",
        "font-src 'self'",
        "img-src 'self' blob: data: https://cdn.runeprofile.com https://api.runeprofile.com",
        // A model that is opened from this computer.
        "connect-src 'self' blob:",
        "form-action 'self'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
  },
);

const forbidden = HttpServerResponse.text("Forbidden", { status: 403 });

/** In front of every path: pages, the API, files and paths that don't exist. */
export const Gate = HttpRouter.middleware(
  Effect.gen(function* () {
    const login = yield* Login;
    const policy = yield* ContentSecurityPolicy;
    return (httpEffect) =>
      checkAccess.pipe(
        Effect.provideService(Login, login),
        Effect.matchEffect({
          onFailure: () => Effect.succeed(forbidden),
          onSuccess: () =>
            httpEffect.pipe(
              Effect.tapDefect((defect) =>
                Effect.logError("A request broke", Cause.die(defect)),
              ),
            ),
        }),
        HttpEffect.withPreResponseHandler((_request, response) =>
          Effect.succeed(
            HttpServerResponse.setHeaders(response, {
              "cache-control": response.headers["cache-control"] ?? "no-store",
              "content-security-policy": policy,
              "cross-origin-opener-policy": "same-origin",
              "cross-origin-resource-policy": "same-origin",
              "referrer-policy": "no-referrer",
              "x-content-type-options": "nosniff",
              "x-frame-options": "DENY",
              "x-robots-tag": "noindex, nofollow",
            }),
          ),
        ),
      );
  }),
  { global: true },
);
