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

import type { Image } from "../icons/png.ts";
import type { TextureSprite } from "../icons/render/colors.ts";
import type { Item } from "../icons/render/items.ts";
import { SourceError } from "../platform/source-error.ts";
import { CacheMirror } from "./cache-mirror.ts";

type Value = string | number | bigint | undefined;
export type Values = ReadonlyMap<number, Value>;

export interface CacheItem extends Item {
  readonly isTradeable: boolean;
  readonly wearpos1: number;
}

interface Named {
  readonly id: number;
  readonly name: string | null;
}

type Files = (
  name: string,
) => Effect.Effect<Option.Option<Uint8Array>, SourceError>;

const VARPLAYER_NAMES = 3;
const MODELS_INDEX = 7;
const TEXTURES_INDEX = 9;

/** The first picture of a sprite, without the empty space around it. */
const toImage = ({ palette, sprites: [sprite] }: cache.Sprites) =>
  sprite && {
    width: sprite.pixelsWidth,
    height: sprite.pixelsHeight,
    pixels: Int32Array.from(sprite.pixels, (color) =>
      color === 0 ? 0 : (palette[color] ?? 0) | 0xff000000,
    ),
  };

const readTextureInfo = (bytes: Uint8Array) => {
  const reader = new cache.Reader(bytes);
  const spriteId = reader.u16();
  reader.u16();
  return { spriteId, isOpaque: reader.u8() === 1 };
};

/** Colors by their number in the palette, with the space around the picture. */
const withSpace = (sprite: cache.Sprite) => {
  const { canvasWidth, pixelsWidth, offsetX, offsetY } = sprite;
  const indexes = new Uint8Array(canvasWidth * sprite.canvasHeight);
  for (let row = 0; row < sprite.pixelsHeight; row++) {
    const start = row * pixelsWidth;
    indexes.set(
      sprite.pixels.subarray(start, start + pixelsWidth),
      (row + offsetY) * canvasWidth + offsetX,
    );
  }
  return indexes;
};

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
    readonly sprite: (
      id: number,
    ) => Effect.Effect<Option.Option<Image>, SourceError>;
    readonly model: (
      id: number,
    ) => Effect.Effect<Option.Option<Uint8Array>, SourceError>;
    readonly textures: Effect.Effect<
      ReadonlyMap<number, TextureSprite>,
      SourceError
    >;
  }
>()("runeprofile/GameCache") {
  static readonly layerFrom = (
    Provider: new (files: cache.FileProvider) => cache.CacheProvider,
    files: Files,
  ) =>
    Layer.effect(
      GameCache,
      Effect.gen(function* () {
        const runPromise = Effect.runPromiseWith(yield* Effect.context());
        const provider = new Provider({
          getFile: (name) =>
            runPromise(files(name).pipe(Effect.map(Option.getOrUndefined))),
        });
        const readCache = <A>(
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

        const sprites = (id: number) =>
          readCache(`sprite ${id}`, (from) => cache.Sprites.load(from, id));

        const readTexture = Effect.fnUntraced(function* (
          file: cache.ArchiveFile,
        ) {
          const { spriteId, isOpaque } = readTextureInfo(file.data);
          const found = yield* sprites(spriteId);
          const sprite = found?.sprites[0];
          if (!found || !sprite) {
            return yield* new SourceError({
              source: "Game cache",
              problem: `no sprite ${spriteId} for texture ${file.id}`,
            });
          }
          const texture: TextureSprite = {
            isOpaque,
            size: found.width,
            indexes: withSpace(sprite),
            palette: found.palette,
          };
          return [file.id, texture] as const;
        });

        return GameCache.of({
          enum: (id) =>
            readCache(`enum ${id}`, (from) => cache.Enum.load(from, id)).pipe(
              Effect.map((found) => Option.fromUndefinedOr(found?.map)),
            ),
          struct: (id) =>
            readCache(`struct ${id}`, (from) =>
              cache.Struct.load(from, id),
            ).pipe(
              Effect.map((found) => Option.fromUndefinedOr(found?.params)),
            ),
          rows: (table) =>
            readCache(`table ${table}`, (from) =>
              cache.DBTable.loadRows(from, table),
            ).pipe(
              Effect.map((rows = []) =>
                rows.map(({ id, values }) => ({
                  id,
                  columns: new Map(values.map((value, i) => [i, value?.[0]])),
                })),
              ),
            ),
          varplayerNames: readCache("names", (from) =>
            cache.GameVal.all(from),
          ).pipe(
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
            readCache(`item ${id}`, (from) => cache.Item.load(from, id)).pipe(
              Effect.map(Option.fromUndefinedOr),
            ),
          items: readCache("items", (from) => cache.Item.all(from)),
          npcs: readCache("npcs", (from) => cache.NPC.all(from)),
          objects: readCache("objects", (from) => cache.Obj.all(from)),
          sprite: (id) =>
            Effect.map(sprites(id), (found) =>
              Option.fromUndefinedOr(found && toImage(found)),
            ),
          model: (id) =>
            readCache(`model ${id}`, (from) =>
              from.getArchive(MODELS_INDEX, id),
            ).pipe(
              Effect.map((model) =>
                Option.fromUndefinedOr(model?.getFile(0)?.data),
              ),
            ),
          textures: readCache("textures", (from) =>
            from.getArchive(TEXTURES_INDEX, 0),
          ).pipe(
            Effect.flatMap((archive) =>
              Effect.forEach(archive?.getFiles().values() ?? [], readTexture),
            ),
            Effect.map((textures) => new Map(textures)),
          ),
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
