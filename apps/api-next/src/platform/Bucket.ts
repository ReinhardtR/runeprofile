import { Context, Effect, Layer, Option } from "effect";
import type { Headers as RequestHeaders } from "effect/http";

/** Our files, in Cloudflare R2. */
export class Bucket extends Context.Service<
  Bucket,
  {
    readonly get: (key: string) => Effect.Effect<Option.Option<R2ObjectBody>>;
    /** Without a body when the headers of a request say they have it already. */
    readonly getIfChanged: (
      key: string,
      headers: RequestHeaders.Headers,
    ) => Effect.Effect<Option.Option<R2ObjectBody | R2Object>>;
  }
>()("runeprofile/Bucket") {
  static readonly layer = (bucket: R2Bucket) =>
    Layer.succeed(Bucket, {
      get: Effect.fn("Bucket.get")((key: string) =>
        Effect.promise(() => bucket.get(key)).pipe(
          Effect.map(Option.fromNullOr),
        ),
      ),
      getIfChanged: Effect.fn("Bucket.getIfChanged")(
        (key: string, headers: RequestHeaders.Headers) =>
          Effect.promise(() =>
            bucket.get(key, { onlyIf: new Headers(headers) }),
          ).pipe(Effect.map(Option.fromNullOr)),
      ),
    });
}
