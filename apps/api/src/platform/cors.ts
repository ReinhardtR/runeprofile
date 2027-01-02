import { Effect } from "effect";
import { HttpMiddleware, HttpRouter, HttpServerRequest } from "effect/http";

import { SITE } from "./site.ts";

const forTheSite = HttpMiddleware.cors({
  allowedOrigins: [
    SITE,
    "https://www.runeprofile.com",
    "https://runeprofile.pages.dev",
    "https://runeprofile-web.reinhardt.workers.dev",
    "http://localhost:3001",
  ],
  allowedMethods: ["GET", "POST", "DELETE", "OPTIONS"],
});

const forEveryone = HttpMiddleware.cors({ exposedHeaders: ["ETag"] });

/** The public API links to the images of clans. */
const FOR_EVERYONE = /^\/(v1|clan-images)\//;

/** Which websites may read our answers. */
export const Cors = HttpRouter.middleware(
  (answer) =>
    Effect.gen(function* () {
      const { url } = yield* HttpServerRequest.HttpServerRequest;
      return yield* FOR_EVERYONE.test(url)
        ? forEveryone(answer)
        : forTheSite(answer);
    }),
  { global: true },
);
