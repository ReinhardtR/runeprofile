import {
  Cause,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Schema,
} from "effect";

/** Without the key, as that can have the id of a player. This gets logged. */
export class KvError extends Schema.TaggedError<KvError>()("KvError", {
  cause: Schema.Defect(),
}) {}

/** For what we can find out again: a KV that doesn't work is an empty one. */
export const orMiss = Effect.catch((error: KvError) =>
  Effect.logError("Reading from KV failed", Cause.fail(error)).pipe(
    Effect.as(Option.none()),
  ),
);

/** Takes a few milliseconds. Without the value, the database has the answer. */
const READ_LIMIT = "2 seconds";
const WRITE_LIMIT = "10 seconds";

interface PutOptions {
  /** Kept forever without it. */
  readonly expiresIn?: Duration.Input;
}

interface GetOptions {
  /**
   * How long Cloudflare may give what it read before. A minute without it, and
   * it can't be less than half of that.
   */
  readonly maxAge?: Duration.Input;
}

/** Cloudflare's key-value storage. A change can take a minute to arrive. */
export class Kv extends Context.Service<
  Kv,
  {
    /** None too when what is saved has another shape, from an older version. */
    readonly get: <A, I>(
      key: string,
      schema: Schema.Codec<A, I>,
      options?: GetOptions,
    ) => Effect.Effect<Option.Option<A>, KvError>;
    readonly put: <A, I>(
      key: string,
      schema: Schema.Codec<A, I>,
      value: A,
      options?: PutOptions,
    ) => Effect.Effect<void, KvError>;
    /** As it is, for what isn't JSON. */
    readonly getText: (
      key: string,
    ) => Effect.Effect<Option.Option<string>, KvError>;
    readonly putText: (
      key: string,
      text: string,
    ) => Effect.Effect<void, KvError>;
    readonly remove: (key: string) => Effect.Effect<void, KvError>;
    /** Leaves a note, to not do something again for a while. */
    readonly mark: (
      key: string,
      why: string,
      options: Required<PutOptions>,
    ) => Effect.Effect<void, KvError>;
    readonly isMarked: (key: string) => Effect.Effect<boolean, KvError>;
  }
>()("runeprofile/Kv") {
  static readonly layer = (kv: KVNamespace) => {
    const attempt = <A>(run: () => Promise<A>, limit: Duration.Input) =>
      Effect.tryPromise({
        try: run,
        catch: (cause) => new KvError({ cause }),
      }).pipe(
        Effect.timeout(limit),
        Effect.catchTag("TimeoutError", (cause) =>
          Effect.fail(new KvError({ cause })),
        ),
      );

    const read = (key: string, { maxAge }: GetOptions = {}) =>
      attempt(
        () =>
          maxAge === undefined
            ? kv.get(key)
            : kv.get(key, { cacheTtl: Duration.toSeconds(maxAge) }),
        READ_LIMIT,
      );

    const write = (key: string, text: string, { expiresIn }: PutOptions = {}) =>
      attempt(
        () =>
          kv.put(
            key,
            text,
            expiresIn === undefined
              ? undefined
              : { expirationTtl: Duration.toSeconds(expiresIn) },
          ),
        WRITE_LIMIT,
      );

    return Layer.succeed(Kv, {
      get: Effect.fn("Kv.get")(function* <A, I>(
        key: string,
        schema: Schema.Codec<A, I>,
        options?: GetOptions,
      ) {
        return Option.flatMap(
          Option.fromNullOr(yield* read(key, options)),
          Schema.decodeUnknownOption(Schema.fromJsonString(schema)),
        );
      }),
      put: Effect.fn("Kv.put")(function* <A, I>(
        key: string,
        schema: Schema.Codec<A, I>,
        value: A,
        options?: PutOptions,
      ) {
        const text = yield* Schema.encodeEffect(Schema.fromJsonString(schema))(
          value,
        ).pipe(Effect.orDie);
        yield* write(key, text, options);
      }),
      getText: Effect.fn("Kv.getText")((key: string) =>
        Effect.map(read(key), Option.fromNullOr),
      ),
      putText: Effect.fn("Kv.putText")((key: string, text: string) =>
        write(key, text),
      ),
      remove: Effect.fn("Kv.remove")((key: string) =>
        attempt(() => kv.delete(key), WRITE_LIMIT),
      ),
      mark: Effect.fn("Kv.mark")(write),
      isMarked: Effect.fn("Kv.isMarked")((key: string) =>
        Effect.map(read(key), (note) => note !== null),
      ),
    });
  };
}
