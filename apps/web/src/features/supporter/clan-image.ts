import { CLAN_IMAGES, ClanImageKind } from "@runeprofile/runescape";

/** Cuts a picture to the size a clan page shows it in. */
export async function fitClanImage(kind: ClanImageKind, file: File) {
  const { width, height, type } = CLAN_IMAGES[kind];
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  const scale = Math.max(width / image.width, height / image.height);
  const [w, h] = [image.width * scale, image.height * scale];
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  image.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.85),
  );
  if (!blob) throw new Error("Could not draw the picture");
  return new File([blob], kind, { type });
}
