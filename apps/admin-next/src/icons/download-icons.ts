import { Effect, Schema, Stream } from "effect";
import { Base64, Zip } from "effect/encoding";
import { HtmlFiles } from "effect/ui/html";

import { Icon } from "./icons.ts";

export const Scale = Schema.Literals([1, 2, 4]);
export type Scale = typeof Scale.Type;

/** Larger with hard edges, as the game draws them. */
const enlarge = Effect.fn("enlarge")(function* (png: Uint8Array, scale: Scale) {
  const bitmap = yield* Effect.tryPromise(() =>
    createImageBitmap(new Blob([new Uint8Array(png)], { type: "image/png" })),
  );
  const canvas = new OffscreenCanvas(
    bitmap.width * scale,
    bitmap.height * scale,
  );
  const context = yield* Effect.fromNullishOr(canvas.getContext("2d"));
  context.imageSmoothingEnabled = false;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = yield* Effect.tryPromise(() => canvas.convertToBlob());
  return yield* HtmlFiles.readAsBytes(blob);
});

const fileName = (name: string) => `${name.replaceAll(/[\\/:]/g, "-")}.png`;

const toFile = Effect.fn("toFile")(function* (icon: Icon, scale: Scale) {
  const png = yield* Effect.fromResult(Base64.decode(icon.png));
  return {
    name: fileName(icon.name),
    bytes: scale === 1 ? png : yield* enlarge(png, scale),
  };
});

export const zipOf = (
  folder: string,
  files: ReadonlyArray<{ readonly name: string; readonly bytes: Uint8Array }>,
) =>
  Stream.fromIterable(files).pipe(
    Stream.map(({ bytes, name }) => Zip.file(`${folder}/${name}`, bytes)),
    Stream.pipeThroughChannel(Zip.encode()),
    Stream.mkUint8Array,
  );

export const Download = Schema.Struct({
  folder: Schema.String,
  icons: Schema.Array(Icon),
  scale: Scale,
  asZip: Schema.Boolean,
});
export interface Download extends Schema.Schema.Type<typeof Download> {}

/** One icon as it is, more of them as a zip. */
export const downloadIcons = Effect.fn("downloadIcons")(function* ({
  asZip,
  folder,
  icons,
  scale,
}: Download) {
  const files = yield* Effect.forEach(icons, (icon) => toFile(icon, scale), {
    concurrency: 5,
  });
  const [first] = files;
  if (first === undefined) return;
  const { bytes, name } = asZip
    ? { name: `${folder}.zip`, bytes: yield* zipOf(folder, files) }
    : first;
  yield* HtmlFiles.download(new File([new Uint8Array(bytes)], name));
});
