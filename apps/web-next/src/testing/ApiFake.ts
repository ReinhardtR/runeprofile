import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

import { ApiUrl } from "../api/Api.ts";
import type { Profile } from "../api/Profile.ts";

/** The API with only these players on it, and nothing but their profile. */
export const ApiFake = (profiles: ReadonlyArray<Profile>) =>
  Layer.mergeAll(
    Layer.succeed(ApiUrl, "http://api.test"),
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
              : Response.json({ code: "AccountNotFound" }, { status: 404 }),
          ),
        );
      }),
    ),
  );
