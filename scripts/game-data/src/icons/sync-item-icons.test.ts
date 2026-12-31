import { NodeServices } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Option, Path } from "effect";
import { Digest } from "effect/crypto";

import { OpenRs2 } from "../cache/open-rs2.ts";
import { Bucket } from "../platform/bucket.ts";
import { makeTestBucket } from "../testing/bucket.ts";
import { encodePng } from "./png.ts";
import { syncItemIcons } from "./sync-item-icons.ts";

const ABYSSAL_WHIP = 4151;
const COINS = 995;

const icon = (color: number) =>
  encodePng({
    width: 36,
    height: 32,
    pixels: new Int32Array(36 * 32).fill(color),
  });
const whip = icon(0xff102030 | 0);
const coins = icon(0xffffff00 | 0);

const etagOf = (bytes: Uint8Array) =>
  Effect.flatMap(Digest.Digest, (digest) =>
    digest.digestHex(Digest.md5, bytes),
  );

const sync = Effect.fnUntraced(function* (
  bucket: Layer.Layer<Bucket>,
  { isForced = false } = {},
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const folder = yield* fs.makeTempDirectoryScoped();
  yield* fs.writeFile(path.join(folder, `${ABYSSAL_WHIP}.png`), whip);
  yield* fs.writeFile(path.join(folder, `${COINS}.png`), coins);
  yield* fs.writeFileString(path.join(folder, "notes.txt"), "not an icon");
  return yield* syncItemIcons({
    isForced,
    iconsFolder: Option.some(folder),
    cacheFolder: Option.none(),
  }).pipe(Effect.provide(Layer.merge(bucket, Layer.mock(OpenRs2, {}))));
});

const layer = Layer.merge(NodeServices.layer, Digest.layerWebCrypto);

describe("syncItemIcons", () => {
  it.effect("uploads what changed, and the manifest after its atlas", () =>
    Effect.gen(function* () {
      const bucket = makeTestBucket({
        [`item/${ABYSSAL_WHIP}.png`]: yield* etagOf(whip),
        [`item/${COINS}.png`]: "something else",
      });
      yield* sync(bucket.layer);
      const [first, atlas = "", manifest] = bucket.keys();
      assert.strictEqual(first, `item/${COINS}.png`);
      assert.match(atlas, /^clog-atlas\.[0-9a-f]{16}\.png$/);
      assert.strictEqual(manifest, "clog-atlas.json");
      assert.include(String(bucket.uploads[2]?.body), atlas);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );

  it.effect("uploads all of them when forced", () =>
    Effect.gen(function* () {
      const bucket = makeTestBucket({
        [`item/${ABYSSAL_WHIP}.png`]: yield* etagOf(whip),
      });
      yield* sync(bucket.layer, { isForced: true });
      assert.strictEqual(bucket.uploads.length, 4);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );

  it.effect("fails when an upload does, and leaves the atlas as it was", () =>
    Effect.gen(function* () {
      const bucket = makeTestBucket({}, [`item/${COINS}.png`]);
      const error = yield* sync(bucket.layer).pipe(Effect.flip);
      assert.strictEqual(error.message, "R2: 1 icon uploads failed");
      assert.deepStrictEqual(bucket.keys(), [`item/${ABYSSAL_WHIP}.png`]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});
