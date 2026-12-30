import { Effect, Option } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { FileNotFound } from "@runeprofile/contract/site/Errors";

import { Bucket } from "../platform/Bucket.ts";
import { Api } from "../site/Api.ts";

export const ClanImagesHttp = HttpApiBuilder.group(
  Api,
  "clanImages",
  Effect.fnUntraced(function* (handlers) {
    const bucket = yield* Bucket;
    return handlers.handle(
      "get",
      Effect.fnUntraced(function* ({ params: { fileName } }) {
        // Usernames, the other keys in this bucket, can't contain a slash.
        const image = yield* bucket.get(`clan-images/${fileName}`);
        if (Option.isNone(image)) return yield* new FileNotFound();
        return HttpServerResponse.raw(image.value.body, {
          contentType: fileName.endsWith(".png") ? "image/png" : "image/jpeg",
          headers: {
            // Uploaded by someone else, so a browser may only treat it as a
            // picture.
            "content-security-policy": "default-src 'none'; sandbox",
            "x-content-type-options": "nosniff",
          },
        });
      }),
    );
  }),
);
