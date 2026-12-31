import * as S3 from "@distilled.cloud/s3";
import { Credentials } from "@distilled.cloud/s3/Credentials";
import { Endpoint } from "@distilled.cloud/s3/Endpoint";
import {
  Config,
  Console,
  Context,
  Effect,
  Layer,
  Option,
  Stream,
} from "effect";
import { HttpClient } from "effect/http";

import { SourceError, asSourceError } from "./source-error.ts";

export interface BucketFile {
  readonly key: string;
  readonly body: Uint8Array | string;
  readonly type: string;
  readonly cacheControl?: string;
}

const config = Config.all({
  account: Config.String("R2_ACCOUNT_ID"),
  accessKeyId: Config.Redacted("R2_ACCESS_KEY_ID"),
  secretAccessKey: Config.Redacted("R2_SECRET_ACCESS_KEY"),
  bucket: Config.String("R2_BUCKET").pipe(
    Config.withDefault("runeprofile-cdn"),
  ),
});

/** Our files, in Cloudflare R2. */
export class Bucket extends Context.Service<
  Bucket,
  {
    readonly get: (
      key: string,
    ) => Effect.Effect<Option.Option<string>, SourceError>;
    readonly put: (file: BucketFile) => Effect.Effect<void, SourceError>;
    readonly etags: (
      prefix: string,
    ) => Effect.Effect<ReadonlyMap<string, string>, SourceError>;
  }
>()("runeprofile/Bucket") {
  static readonly layer = Layer.effect(
    Bucket,
    Effect.gen(function* () {
      const { account, bucket, ...keys } = yield* config;
      const context = Context.make(
        HttpClient.HttpClient,
        yield* HttpClient.HttpClient,
      ).pipe(
        Context.add(
          Endpoint,
          Effect.succeed(`https://${account}.r2.cloudflarestorage.com`),
        ),
        Context.add(
          Credentials,
          Effect.succeed({ ...keys, sessionToken: undefined, region: "auto" }),
        ),
      );

      const get = Effect.fn("Bucket.get")(
        function* (key: string) {
          const body = yield* S3.getObject({ Bucket: bucket, Key: key }).pipe(
            Effect.map(({ Body }) => Body),
            Effect.catchTag("NoSuchKey", () => Effect.undefined),
          );
          if (!body) return Option.none();
          const text = yield* Stream.mkString(Stream.decodeText(body));
          return Option.liftPredicate(text, (text) => text !== "");
        },
        (effect) => effect.pipe(asSourceError("R2"), Effect.provide(context)),
      );

      const put = Effect.fn("Bucket.put")(
        (file: BucketFile) =>
          S3.putObject({
            Bucket: bucket,
            Key: file.key,
            Body: file.body,
            ContentType: file.type,
            CacheControl: file.cacheControl,
          }),
        (effect) =>
          effect.pipe(
            Effect.asVoid,
            asSourceError("R2"),
            Effect.provide(context),
          ),
      );

      const etags = Effect.fn("Bucket.etags")(
        (prefix: string) =>
          S3.listObjectsV2
            .pages({ Bucket: bucket, Prefix: prefix })
            .pipe(Stream.runCollect),
        (effect) =>
          effect.pipe(
            asSourceError("R2"),
            Effect.map((pages) => {
              const files = pages.flatMap(({ Contents = [] }) => Contents);
              return new Map(
                files.flatMap(({ Key, ETag }) =>
                  Key && ETag ? [[Key, ETag.replaceAll('"', "")] as const] : [],
                ),
              );
            }),
            Effect.provide(context),
          ),
      );

      return Bucket.of({ get, put, etags });
    }),
  );

  /** Prints what would be uploaded. Without keys the bucket looks empty. */
  static readonly layerDryRun = Layer.effect(
    Bucket,
    Effect.gen(function* () {
      const bucket = yield* Bucket;
      yield* Console.log("Dry run: nothing is uploaded.");
      return Bucket.of({
        ...bucket,
        put: ({ key, body, type, cacheControl }) =>
          Console.log(
            `Would upload ${key} (${body.length} bytes, ${type}, ${cacheControl ?? "no cache control"})`,
          ),
      });
    }),
  ).pipe(
    Layer.provide(
      Layer.catchTag(Bucket.layer, "ConfigError", () =>
        Layer.succeed(Bucket, {
          get: () => Effect.succeedNone,
          put: () => Effect.void,
          etags: () => Effect.succeed(new Map()),
        }),
      ),
    ),
  );
}
