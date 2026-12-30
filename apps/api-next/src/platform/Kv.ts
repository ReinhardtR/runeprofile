import { Context, Duration, Effect, Layer, Option, Schema } from "effect";

export class KvError extends Schema.TaggedError<KvError>()("KvError", {
  key: Schema.String,
  cause: Schema.Defect(),
}) {}

type JsonCodec<A, I> = Schema.Codec<A, I>;

interface PutOptions {
  readonly expiresIn: Duration.Input;
}

/** Cloudflare's key-value storage. A change can take a minute to arrive. */
export class Kv extends Context.Service<
  Kv,
  {
    /** None too when what is saved has another shape, from an older version. */
    readonly get: <A, I>(
      key: string,
      schema: JsonCodec<A, I>,
    ) => Effect.Effect<Option.Option<A>, KvError>;
    readonly put: <A, I>(
      key: string,
      schema: JsonCodec<A, I>,
      value: A,
      options: PutOptions,
    ) => Effect.Effect<void, KvError>;
  }
>()("runeprofile/Kv") {
  static readonly layer = (kv: KVNamespace) =>
    Layer.succeed(Kv, {
      get: Effect.fn("Kv.get")(function* <A, I>(
        key: string,
        schema: JsonCodec<A, I>,
      ) {
        const text = yield* Effect.tryPromise({
          try: () => kv.get(key),
          catch: (cause) => new KvError({ key, cause }),
        });
        return Option.flatMap(
          Option.fromNullOr(text),
          Schema.decodeUnknownOption(Schema.fromJsonString(schema)),
        );
      }),
      put: Effect.fn("Kv.put")(function* <A, I>(
        key: string,
        schema: JsonCodec<A, I>,
        value: A,
        options: PutOptions,
      ) {
        const text = yield* Schema.encodeEffect(Schema.fromJsonString(schema))(
          value,
        ).pipe(Effect.orDie);
        yield* Effect.tryPromise({
          try: () =>
            kv.put(key, text, {
              expirationTtl: Duration.toSeconds(options.expiresIn),
            }),
          catch: (cause) => new KvError({ key, cause }),
        });
      }),
    });
}
