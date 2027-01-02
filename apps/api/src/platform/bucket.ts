import { Array, Context, Effect, Layer, Option, Schema } from "effect";
import type { Headers as RequestHeaders } from "effect/http";

export class BucketError extends Schema.TaggedError<BucketError>()(
  "BucketError",
  { key: Schema.String, cause: Schema.Defect() },
) {}

/** A file takes a fraction of a second. Nobody should wait for one that hangs. */
const TIME_LIMIT = "5 seconds";

/** Our files, in Cloudflare R2. */
export class Bucket extends Context.Service<
  Bucket,
  {
    readonly get: (key: string) => Effect.Effect<Option.Option<R2ObjectBody>>;
    /** What there is to know of a file, without what is in it. */
    readonly head: (key: string) => Effect.Effect<Option.Option<R2Object>>;
    /** Without a body when the headers of a request say they have it already. */
    readonly getIfChanged: (
      key: string,
      headers: RequestHeaders.Headers,
    ) => Effect.Effect<Option.Option<R2ObjectBody | R2Object>>;
    readonly put: (
      key: string,
      file: { readonly bytes: Uint8Array; readonly contentType: string },
    ) => Effect.Effect<void, BucketError>;
    /** Does nothing when there is no such file. */
    readonly move: (
      from: string,
      to: string,
    ) => Effect.Effect<void, BucketError>;
    readonly remove: (
      keys: Array.NonEmptyReadonlyArray<string>,
    ) => Effect.Effect<void, BucketError>;
  }
>()("runeprofile/Bucket") {
  static readonly layer = (bucket: R2Bucket) => {
    const attempt = <A>(key: string, run: () => Promise<A>) =>
      Effect.tryPromise({
        try: run,
        catch: (cause) => new BucketError({ key, cause }),
      }).pipe(
        Effect.timeout(TIME_LIMIT),
        Effect.catchTag("TimeoutError", (cause) =>
          Effect.fail(new BucketError({ key, cause })),
        ),
      );
    return Layer.succeed(Bucket, {
      get: Effect.fn("Bucket.get")((key: string) =>
        Effect.promise(() => bucket.get(key)).pipe(
          Effect.map(Option.fromNullOr),
        ),
      ),
      head: Effect.fn("Bucket.head")((key: string) =>
        Effect.promise(() => bucket.head(key)).pipe(
          Effect.map(Option.fromNullOr),
        ),
      ),
      getIfChanged: Effect.fn("Bucket.getIfChanged")(
        (key: string, headers: RequestHeaders.Headers) =>
          Effect.promise(() =>
            bucket.get(key, { onlyIf: new Headers(headers) }),
          ).pipe(Effect.map(Option.fromNullOr)),
      ),
      put: Effect.fn("Bucket.put")((key, { bytes, contentType }) =>
        attempt(key, () =>
          bucket.put(key, bytes, { httpMetadata: { contentType } }),
        ),
      ),
      move: Effect.fn("Bucket.move")(function* (from, to) {
        const file = yield* attempt(from, () => bucket.get(from));
        if (file === null) return;
        const bytes = yield* attempt(from, () => file.arrayBuffer());
        const { httpMetadata = {} } = file;
        yield* attempt(to, () => bucket.put(to, bytes, { httpMetadata }));
        yield* attempt(from, () => bucket.delete(from));
      }),
      remove: Effect.fn("Bucket.remove")((keys) =>
        attempt(keys[0], () => bucket.delete([...keys])),
      ),
    });
  };
}
