import * as cache from "@abextm/cache2";
import {
  Config,
  Context,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
} from "effect";
import type { HttpClient } from "effect/http";

import { SourceError } from "../platform/SourceError.ts";
import { CacheMirror } from "./CacheMirror.ts";

type Value = string | number | bigint | undefined;
export type Values = ReadonlyMap<number, Value>;

export interface CacheItem {
  readonly id: number;
  readonly name: string | null;
  readonly isTradeable: boolean;
  readonly wearpos1: number;
  readonly noteTemplate: number;
  readonly placeholderTemplate: number;
}

interface Named {
  readonly id: number;
  readonly name: string | null;
}

type Files = (
  name: string,
) => Effect.Effect<Option.Option<Uint8Array>, SourceError>;

const VARPLAYER_NAMES = 3;

/** The game's own data. Nothing is found for an id it doesn't have. */
export class GameCache extends Context.Service<
  GameCache,
  {
    readonly enum: (
      id: number,
    ) => Effect.Effect<Option.Option<Values>, SourceError>;
    readonly struct: (
      id: number,
    ) => Effect.Effect<Option.Option<Values>, SourceError>;
    /** For every row its id, and per column the first value. */
    readonly rows: (
      table: number,
    ) => Effect.Effect<
      ReadonlyArray<{ readonly id: number; readonly columns: Values }>,
      SourceError
    >;
    readonly varplayerNames: Effect.Effect<
      ReadonlyMap<number, string>,
      SourceError
    >;
    readonly item: (
      id: number,
    ) => Effect.Effect<Option.Option<CacheItem>, SourceError>;
    readonly items: Effect.Effect<ReadonlyArray<CacheItem>, SourceError>;
    readonly npcs: Effect.Effect<ReadonlyArray<Named>, SourceError>;
    readonly objects: Effect.Effect<ReadonlyArray<Named>, SourceError>;
  }
>()("runeprofile/GameCache") {
  static readonly layerFrom = (
    Provider: new (files: cache.FileProvider) => cache.CacheProvider,
    files: Files,
  ) =>
    Layer.effect(
      GameCache,
      Effect.gen(function* () {
        const run = Effect.runPromiseWith(yield* Effect.context());
        const provider = new Provider({
          getFile: (name) =>
            run(files(name).pipe(Effect.map(Option.getOrUndefined))),
        });
        const use = <A>(
          what: string,
          read: (provider: cache.CacheProvider) => Promise<A>,
        ) =>
          Effect.tryPromise({
            try: () => read(provider),
            catch: (cause) =>
              cause instanceof SourceError
                ? cause
                : new SourceError({
                    source: "Game cache",
                    problem: `can't read ${what}: ${String(cause)}`,
                    cause,
                  }),
          });

        return GameCache.of({
          enum: (id) =>
            use(`enum ${id}`, (from) => cache.Enum.load(from, id)).pipe(
              Effect.map((found) => Option.fromUndefinedOr(found?.map)),
            ),
          struct: (id) =>
            use(`struct ${id}`, (from) => cache.Struct.load(from, id)).pipe(
              Effect.map((found) => Option.fromUndefinedOr(found?.params)),
            ),
          rows: (table) =>
            use(`table ${table}`, (from) =>
              cache.DBTable.loadRows(from, table),
            ).pipe(
              Effect.map((rows = []) =>
                rows.map(({ id, values }) => ({
                  id,
                  columns: new Map(values.map((value, i) => [i, value?.[0]])),
                })),
              ),
            ),
          varplayerNames: use("names", (from) => cache.GameVal.all(from)).pipe(
            Effect.map(
              (all: ReadonlyMap<number, Map<number, cache.GameVal>>) =>
                new Map(
                  [...(all.get(VARPLAYER_NAMES) ?? [])].map(
                    ([id, { name }]) => [id, name],
                  ),
                ),
            ),
          ),
          item: (id) =>
            use(`item ${id}`, (from) => cache.Item.load(from, id)).pipe(
              Effect.map(Option.fromUndefinedOr),
            ),
          items: use("items", (from) => cache.Item.all(from)),
          npcs: use("npcs", (from) => cache.NPC.all(from)),
          objects: use("objects", (from) => cache.Obj.all(from)),
        });
      }),
    );

  static readonly layerDisk = (folder: string) =>
    Layer.unwrap(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        return GameCache.layerFrom(cache.DiskCacheProvider, (name) =>
          fs.readFile(path.join(folder, name)).pipe(
            Effect.asSome,
            Effect.catchReason(
              "PlatformError",
              "NotFound",
              () => Effect.succeedNone,
            ),
            Effect.mapError(
              (cause) =>
                new SourceError({
                  source: folder,
                  problem: cause.message,
                  cause,
                }),
            ),
          ),
        );
      }),
    );

  static readonly layerMirror = (commit: string) =>
    Layer.unwrap(
      Effect.map(CacheMirror, (mirror) =>
        GameCache.layerFrom(cache.FlatCacheProvider, (name) =>
          mirror.file(commit, name),
        ),
      ),
    ).pipe(Layer.provide(CacheMirror.layer));

  /** A disk store when `OSRS_CACHE_DIR` has one, else the mirror. */
  static readonly layer = Layer.unwrap(
    Effect.gen(function* () {
      const folder = yield* Config.option(Config.String("OSRS_CACHE_DIR"));
      const commit = yield* Config.String("OSRS_CACHE_COMMIT").pipe(
        Config.withDefault("master"),
      );
      const layer: Layer.Layer<
        GameCache,
        Config.ConfigError,
        FileSystem.FileSystem | Path.Path | HttpClient.HttpClient
      > = Option.isSome(folder)
        ? GameCache.layerDisk(folder.value)
        : GameCache.layerMirror(commit);
      return layer;
    }),
  );
}
