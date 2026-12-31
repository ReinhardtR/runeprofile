import { Effect, Option } from "effect";
import { HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { FileNotFound } from "@runeprofile/contract/site/errors";

import { Bucket } from "../platform/bucket.ts";
import { Api } from "../site/api.ts";
import { pictureKey } from "./clan-pictures.ts";

export const ClanImagesHttp = HttpApiBuilder.group(
  Api,
  "clanImages",
  Effect.fnUntraced(function* (handlers) {
    const bucket = yield* Bucket;
    return handlers.handle(
      "get",
      Effect.fnUntraced(function* ({ params: { fileName } }) {
        // Usernames, the other keys in this bucket, can't contain a slash.
        const image = yield* bucket.get(pictureKey(fileName));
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
