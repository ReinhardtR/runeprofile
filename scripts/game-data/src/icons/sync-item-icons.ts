import { Console, Effect, FileSystem, Option, Path, Ref } from "effect";
import { Digest } from "effect/crypto";

import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";

import { GameCache } from "../cache/game-cache.ts";
import { OpenRs2 } from "../cache/open-rs2.ts";
import { Bucket } from "../platform/bucket.ts";
import { SourceError } from "../platform/source-error.ts";
import { drawAtlas, layOut } from "./atlas.ts";
import { drawItemIcons } from "./draw-item-icons.ts";

type Icons = ReadonlyMap<number, Uint8Array>;

const CDN = "https://cdn.runeprofile.com";
const FOREVER = "public, max-age=31536000, immutable";
const UPLOADS_AT_ONCE = 16;
const SHOWN_FAILURES = 20;

const ITEM_KEY = /^item\/\d+\.png$/;
const keyOf = (id: number) => `item/${id}.png`;

const readIcons = Effect.fn("readIcons")(function* (folder: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const icons = new Map<number, Uint8Array>();
  for (const file of yield* fs.readDirectory(folder)) {
    const id = /^(\d+)\.png$/.exec(file)?.[1];
    if (id) icons.set(Number(id), yield* fs.readFile(path.join(folder, file)));
  }
  if (icons.size === 0) {
    return yield* new SourceError({ source: folder, problem: "no icons" });
  }
  return icons;
});

const downloadLatestCache = Effect.gen(function* () {
  const openRs2 = yield* OpenRs2;
  const fs = yield* FileSystem.FileSystem;
  yield* Console.log("Finding the latest live cache on OpenRS2...");
  const latest = yield* openRs2.latest;
  yield* Console.log(`Using cache ${latest.id} (${latest.timestamp})`);
  return yield* openRs2.download(latest, yield* fs.makeTempDirectoryScoped());
});

const uploadIcons = Effect.fn("uploadIcons")(function* (
  icons: Icons,
  isForced: boolean,
) {
  const bucket = yield* Bucket;
  const digest = yield* Digest.Digest;

  const etags = yield* bucket.etags("item/");
  const uploaded = [...etags.keys()].filter((key) => ITEM_KEY.test(key));
  yield* Console.log(`${icons.size} icons, ${uploaded.length} in the bucket.`);
  const pending = yield* Effect.filter(icons, ([id, icon]) =>
    isForced
      ? Effect.succeed(true)
      : Effect.map(
          digest.digestHex(Digest.md5, icon),
          (md5) => etags.get(keyOf(id)) !== md5,
        ),
  );
  const unchanged = icons.size - pending.length;
  if (pending.length === 0) {
    yield* Console.log(`All ${unchanged} item icons are already up to date.`);
    return;
  }

  yield* Console.log(
    `Uploading ${pending.length} icons (${unchanged} unchanged)...`,
  );
  const done = yield* Ref.make(0);
  const [, failed] = yield* Effect.partition(
    pending,
    ([id, body]) =>
      bucket
        .put({
          key: keyOf(id),
          body,
          type: "image/png",
          cacheControl: FOREVER,
        })
        .pipe(
          Effect.andThen(Ref.updateAndGet(done, (count) => count + 1)),
          Effect.tap((count) =>
            count % 500 === 0
              ? Console.log(`  ${count}/${pending.length}`)
              : Effect.void,
          ),
          Effect.mapError(({ message }) => `item ${id}: ${message}`),
        ),
    { concurrency: UPLOADS_AT_ONCE },
  );
  yield* Console.log(
    `Uploaded ${yield* Ref.get(done)} icons (${unchanged} unchanged).`,
  );
  if (failed.length > 0) {
    for (const problem of failed.slice(0, SHOWN_FAILURES))
      yield* Console.error(`Failed to upload the icon of ${problem}`);
    return yield* new SourceError({
      source: "R2",
      problem: `${failed.length} icon uploads failed`,
    });
  }
});

const uploadAtlas = Effect.fn("uploadAtlas")(function* (icons: Icons) {
  const bucket = yield* Bucket;
  const digest = yield* Digest.Digest;

  const ids = COLLECTION_LOG_ITEM_IDS.toSorted((a, b) => a - b);
  const missing = ids.filter((id) => !icons.has(id));
  if (missing.length > 0) {
    yield* Console.warn(
      `${missing.length} collection log items have no icon and were left out of the atlas: ${missing.join(", ")}`,
    );
  }

  const cells = ids.flatMap((id) => {
    const icon = icons.get(id);
    return icon ? [[id, icon] as const] : [];
  });
  const atlas = yield* drawAtlas(cells);
  const hash = yield* digest.digestHex(Digest.md5, atlas);
  const key = `clog-atlas.${hash.slice(0, 16)}.png`;
  const layout = layOut(cells.map(([id]) => id));

  // In this order, so that the manifest never names a file that isn't there.
  yield* bucket.put({
    key,
    body: atlas,
    type: "image/png",
    cacheControl: FOREVER,
  });
  yield* bucket.put({
    key: "clog-atlas.json",
    body: JSON.stringify({ atlas: `${CDN}/${key}`, ...layout }),
    type: "application/json",
    cacheControl: "public, max-age=300",
  });
  yield* Console.log(
    `Uploaded clog atlas ${key} (${cells.length} icons, ${layout.width}x${layout.height}, ${Math.round(atlas.length / 1024)}KB) and manifest.`,
  );
});

export interface SyncOptions {
  readonly isForced: boolean;
  /** Drawn from the latest cache when there is neither a folder nor a cache. */
  readonly iconsFolder: Option.Option<string>;
  readonly cacheFolder: Option.Option<string>;
}

export const syncItemIcons = Effect.fn("syncItemIcons")(function* ({
  isForced,
  iconsFolder,
  cacheFolder,
}: SyncOptions) {
  const icons = yield* Option.match(iconsFolder, {
    onSome: readIcons,
    onNone: () =>
      Effect.gen(function* () {
        const folder = Option.isSome(cacheFolder)
          ? cacheFolder.value
          : yield* downloadLatestCache;
        return yield* drawItemIcons().pipe(
          Effect.provide(GameCache.layerDisk(folder)),
        );
      }).pipe(Effect.scoped),
  });
  yield* uploadIcons(icons, isForced);
  yield* uploadAtlas(icons);
  yield* Console.log("Finished syncing item icons.");
});
