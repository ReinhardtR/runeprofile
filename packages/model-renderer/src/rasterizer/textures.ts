import {
  Budget,
  MAX_TEXTURES,
  MAX_TEXTURE_BYTES,
  MAX_TEXTURE_PIXELS,
} from "./limits";
import { type Image, decodePng } from "./png";

export type Textures = {
  /** u,v per vertex */
  uvs: Float32Array;
  /** per face, nothing for one that is only colored */
  ofFaces: (Image | undefined)[];
};

/** The images at these places. Any that is broken or too large is left out. */
export async function decodeTextures(
  places: Iterable<number>,
  pngAt: (place: number) => Uint8Array | undefined,
): Promise<Map<number, Image>> {
  const bytes = new Budget("bytes of textures", MAX_TEXTURE_BYTES);
  const images = new Map<number, Image>();
  for (const place of [...new Set(places)].slice(0, MAX_TEXTURES)) {
    try {
      const png = pngAt(place);
      if (!png) continue;
      bytes.spend(png.length);
      images.set(place, await decodePng(png, MAX_TEXTURE_PIXELS));
    } catch {
      continue;
    }
  }
  return images;
}
