import { Context, Effect, Layer, Option, Result } from "effect";
import { type Headers, HttpServerResponse } from "effect/http";

import { Bucket, type BucketError } from "../platform/bucket.ts";

interface ModelFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

type Serve = (
  username: string,
  headers: Headers.Headers,
) => Effect.Effect<Option.Option<HttpServerResponse.HttpServerResponse>>;

export const playerKey = (username: string) => username.toLowerCase();
const petKey = (username: string) => `${username.toLowerCase()}-pet`;

/** The 3D models that players upload. They are filed under their name. */
export class Models extends Context.Service<
  Models,
  {
    /** As a file, or as a 304 for someone who has it already. */
    readonly servePlayer: Serve;
    readonly servePet: Serve;
    /** Without a pet, the one from before goes away. */
    readonly save: (
      username: string,
      models: { readonly player: ModelFile; readonly pet: ModelFile | null },
    ) => Effect.Effect<void, BucketError>;
    /** Both files are done when it fails, so they can be moved back. */
    readonly rename: (
      from: string,
      to: string,
    ) => Effect.Effect<void, BucketError>;
    readonly remove: (username: string) => Effect.Effect<void, BucketError>;
  }
>()("runeprofile/Models") {
  static readonly layer = Layer.effect(
    Models,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const serve = Effect.fn("Models.serve")(function* (
        key: string,
        asked: Headers.Headers,
      ) {
        const found = yield* bucket.getIfChanged(key, asked);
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

      const save = Effect.fn("Models.save")(function* (
        username: string,
        models: { readonly player: ModelFile; readonly pet: ModelFile | null },
      ) {
        yield* bucket.put(playerKey(username), models.player);
        yield* models.pet
          ? bucket.put(petKey(username), models.pet)
          : bucket.remove([petKey(username)]);
      });

      const rename = Effect.fn("Models.rename")(function* (
        from: string,
        to: string,
      ) {
        if (playerKey(from) === playerKey(to)) return;
        const results = yield* Effect.all(
          [
            bucket.move(playerKey(from), playerKey(to)),
            bucket.move(petKey(from), petKey(to)),
          ],
          { concurrency: "unbounded", mode: "result" },
        );
        yield* Effect.fromResult(Result.all(results));
      });

      return Models.of({
        servePlayer: (username, headers) => serve(playerKey(username), headers),
        servePet: (username, headers) => serve(petKey(username), headers),
        save,
        rename,
        remove: (username) =>
          bucket.remove([playerKey(username), petKey(username)]),
      });
    }),
  );
}
