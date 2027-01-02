import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import type { Profile } from "@runeprofile/contract/site/profiles";

import { ApiUrl } from "../api/api-url.ts";
import { Retries } from "../api/retry-reads.ts";

/** The API with only these players on it, and nothing but their profile. */
export const ApiFake = (profiles: ReadonlyArray<Profile>) =>
  Layer.mergeAll(
    Layer.succeed(ApiUrl, "http://api.test"),
    Layer.succeed(Retries, 0),
    Layer.succeed(
      HttpClient.HttpClient,
      HttpClient.make((request, url) => {
        const profile = profiles.find(
          ({ username }) => url.pathname === `/profiles/${username}`,
        );
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            profile
              ? Response.json(profile)
              : Response.json(
                  { code: "AccountNotFound", message: "Account not found." },
                  { status: 404 },
                ),
          ),
        );
      }),
    ),
  );
