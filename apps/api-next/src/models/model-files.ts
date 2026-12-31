import { Context, Effect, Layer, Result } from "effect";

import { Bucket, type BucketError } from "../platform/bucket.ts";

export interface ModelFile {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

const playerKey = (username: string) => username.toLowerCase();
const petKey = (username: string) => `${username.toLowerCase()}-pet`;

/** The 3D models that players upload. They are filed under their name. */
export class ModelFiles extends Context.Service<
  ModelFiles,
  {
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
>()("runeprofile/ModelFiles") {
  static readonly layer = Layer.effect(
    ModelFiles,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const save = Effect.fn("ModelFiles.save")(function* (
        username: string,
        models: { readonly player: ModelFile; readonly pet: ModelFile | null },
      ) {
        yield* bucket.put(playerKey(username), models.player);
        yield* models.pet
          ? bucket.put(petKey(username), models.pet)
          : bucket.remove([petKey(username)]);
      });

      const rename = Effect.fn("ModelFiles.rename")(function* (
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

      return ModelFiles.of({
        save,
        rename,
        remove: (username) =>
          bucket.remove([playerKey(username), petKey(username)]),
      });
    }),
  );
}
