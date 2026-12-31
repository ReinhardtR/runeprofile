import {
  Array,
  Console,
  Context,
  DateTime,
  Effect,
  FileSystem,
  Layer,
  Option,
  Order,
  Path,
  PlatformError,
  Schema,
  Stream,
} from "effect";
import { Zip } from "effect/encoding";
import { HttpClient, HttpClientResponse } from "effect/http";

import { SourceError, asSourceError } from "../platform/source-error.ts";

const SITE = "https://archive.openrs2.org";

const Timestamp = Schema.String.check(
  Schema.makeFilter((text) => Option.isSome(DateTime.make(text)), {
    expected: "a date",
  }),
);

const ListedCache = Schema.Struct({
  id: Schema.Int,
  scope: Schema.String,
  game: Schema.String,
  environment: Schema.String,
  language: Schema.String,
  timestamp: Schema.NullOr(Timestamp),
  disk_store_valid: Schema.Boolean,
});

export interface LiveCache {
  readonly id: number;
  readonly scope: string;
  readonly timestamp: string;
}

const newestFirst = Order.flip(
  Order.mapInput(DateTime.Order, ({ timestamp }: LiveCache) =>
    DateTime.makeUnsafe(timestamp),
  ),
);

export const latestLiveCache = (
  caches: ReadonlyArray<typeof ListedCache.Type>,
): Option.Option<LiveCache> =>
  Array.head(
    Array.sort(
      caches.flatMap(({ id, scope, timestamp, ...cache }) =>
        cache.game === "oldschool" &&
        cache.environment === "live" &&
        cache.language === "en" &&
        cache.disk_store_valid &&
        timestamp !== null
          ? [{ id, scope, timestamp }]
          : [],
      ),
      newestFirst,
    ),
  );

/** The archive names its own files, so only what we expect is written. */
const STORE_FILE = /^cache\/(main_file_cache\.\w+)$/;

/** An archive of every cache, which can lag hours behind the game. */
export class OpenRs2 extends Context.Service<
  OpenRs2,
  {
    readonly latest: Effect.Effect<LiveCache, SourceError>;
    /** Gives the folder with the disk store. */
    readonly download: (
      cache: LiveCache,
      folder: string,
    ) => Effect.Effect<string, SourceError | PlatformError.PlatformError>;
  }
>()("runeprofile/OpenRs2") {
  static readonly layer = Layer.effect(
    OpenRs2,
    Effect.gen(function* () {
      const client = HttpClient.filterStatusOk(yield* HttpClient.HttpClient);
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;

      const latest = client.get(`${SITE}/caches.json`).pipe(
        Effect.flatMap(
          HttpClientResponse.schemaBodyJson(Schema.Array(ListedCache)),
        ),
        asSourceError("OpenRS2"),
        Effect.map(latestLiveCache),
        Effect.flatMap(
          Option.match({
            onNone: () =>
              new SourceError({
                source: "OpenRS2",
                problem: "no valid live oldschool cache",
              }),
            onSome: Effect.succeed,
          }),
        ),
        Effect.withSpan("OpenRs2.latest"),
      );

      const download = Effect.fn("OpenRs2.download")(function* (
        cache: LiveCache,
        folder: string,
      ) {
        const store = path.join(folder, "cache");
        yield* fs.remove(folder, { recursive: true, force: true });
        yield* fs.makeDirectory(store, { recursive: true });

        const url = `${SITE}/caches/${cache.scope}/${cache.id}/disk.zip`;
        yield* Console.log(`Downloading ${url}...`);
        yield* client.get(url).pipe(
          HttpClientResponse.stream,
          Stream.pipeThroughChannel(Zip.decode()),
          Stream.runForEach(({ header, body }) => {
            const name = STORE_FILE.exec(header.path)?.[1];
            return name && body
              ? Stream.run(body, fs.sink(path.join(store, name)))
              : Effect.void;
          }),
          asSourceError("OpenRS2"),
        );

        if (!(yield* fs.exists(path.join(store, "main_file_cache.dat2")))) {
          return yield* new SourceError({
            source: "OpenRS2",
            problem: `no disk store in ${url}`,
          });
        }
        return store;
      });

      return OpenRs2.of({ latest, download });
    }),
  );
}
