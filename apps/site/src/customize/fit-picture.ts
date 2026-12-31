import { Effect, Schema } from "effect";

import { CLAN_IMAGES } from "@runeprofile/runescape/clan-page";

export const PictureKind = Schema.Literals(["logo", "banner"]);
export type PictureKind = typeof PictureKind.Type;

class UnusablePicture extends Schema.TaggedError<UnusablePicture>()(
  "UnusablePicture",
  {},
) {}

/** Cuts a picture to the size a clan page shows it in, and gives its URL. */
export const fitPicture = Effect.fnUntraced(function* (
  kind: PictureKind,
  file: File,
) {
  const { width, height, type } = CLAN_IMAGES[kind];
  const image = yield* Effect.acquireRelease(
    Effect.tryPromise({
      try: () => createImageBitmap(file),
      catch: () => new UnusablePicture(),
    }),
    (image) => Effect.sync(() => image.close()),
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return yield* new UnusablePicture();
  context.imageSmoothingQuality = "high";
  const scale = Math.max(width / image.width, height / image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);

  const blob = yield* Effect.callback<Blob, UnusablePicture>((resume) =>
    canvas.toBlob(
      (blob) =>
        resume(
          blob ? Effect.succeed(blob) : Effect.fail(new UnusablePicture()),
        ),
      type,
      0.85,
    ),
  );
  return URL.createObjectURL(blob);
}, Effect.scoped);
