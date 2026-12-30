import { Context, Effect, Layer, Option } from "effect";

/** Our files, in Cloudflare R2. */
export class Bucket extends Context.Service<
  Bucket,
  {
    readonly get: (key: string) => Effect.Effect<Option.Option<R2ObjectBody>>;
  }
>()("runeprofile/Bucket") {
  static readonly layer = (bucket: R2Bucket) =>
    Layer.succeed(Bucket, {
      get: Effect.fn("Bucket.get")((key: string) =>
        Effect.promise(() => bucket.get(key)).pipe(
          Effect.map(Option.fromNullOr),
        ),
      ),
    });
}
