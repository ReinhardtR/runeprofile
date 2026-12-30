import { Context, Effect, Layer, Option } from "effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";

import { Bucket } from "../platform/Bucket.ts";

type Serve = (
  username: string,
) => Effect.Effect<
  Option.Option<HttpServerResponse.HttpServerResponse>,
  never,
  HttpServerRequest.HttpServerRequest
>;

/** The 3D models that players upload. */
export class Models extends Context.Service<
  Models,
  {
    /** As a file, or as a 304 for someone who has it already. */
    readonly servePlayer: Serve;
    readonly servePet: Serve;
  }
>()("runeprofile/Models") {
  static readonly layer = Layer.effect(
    Models,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const serve = Effect.fn("Models.serve")(function* (key: string) {
        const request = yield* HttpServerRequest.HttpServerRequest;
        const found = yield* bucket.getIfChanged(key, request.headers);
        return Option.map(found, (model) => {
          const headers = {
            etag: model.httpEtag,
            // The oldest ones were saved without a type.
            "content-type":
              model.httpMetadata?.contentType ?? "application/octet-stream",
          };
          return "body" in model
            ? HttpServerResponse.raw(model.body, { headers })
            : HttpServerResponse.empty({ status: 304, headers });
        });
      });

      return Models.of({
        servePlayer: (username) => serve(username.toLowerCase()),
        servePet: (username) => serve(`${username.toLowerCase()}-pet`),
      });
    }),
  );
}
