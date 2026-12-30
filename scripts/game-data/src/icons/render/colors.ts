// Ported from RuneLite. Copyright (c) 2016-2018, Adam <Adam@sigterm.info>, (c) 2020 Abex. See LICENSE.
import { at } from "./ints.ts";

const brighten = (part: number, brightness: number) =>
  Math.trunc((part / 256) ** brightness * 256);

export const withBrightness = (rgb: number, brightness: number): number =>
  (brighten(rgb >> 16, brightness) << 16) |
  (brighten((rgb >> 8) & 255, brightness) << 8) |
  brighten(rgb & 255, brightness);

const hslToRgb = (hsl: number, brightness: number) => {
  const hue = ((hsl >> 10) & 63) / 64 + 0.5 / 64;
  const saturation = ((hsl >> 7) & 7) / 8 + 0.5 / 8;
  const luminance = (hsl & 127) / 128;

  const chroma = (1 - Math.abs(2 * luminance - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue * 6) % 2) - 1));
  const darkest = luminance - chroma / 2;
  const part = (extra: number) => Math.trunc((darkest + extra) * 256);
  const rgb = (r: number, g: number, b: number) =>
    withBrightness((part(r) << 16) | (part(g) << 8) | part(b), brightness) || 1;

  switch (Math.trunc(hue * 6)) {
    case 0:
      return rgb(chroma, x, 0);
    case 1:
      return rgb(x, chroma, 0);
    case 2:
      return rgb(0, chroma, x);
    case 3:
      return rgb(0, x, chroma);
    case 4:
      return rgb(x, 0, chroma);
    default:
      return rgb(chroma, 0, x);
  }
};

/** The color of every hue, saturation and luminance. Never 0: that is empty. */
export const createPalette = (brightness: number): Int32Array =>
  Int32Array.from({ length: 65536 }, (_, hsl) => hslToRgb(hsl, brightness));

export const limitLight = (light: number): number =>
  Math.min(Math.max(light, 2), 126);

export const shade = (hsl: number, light: number): number =>
  (hsl & 65408) + limitLight(((hsl & 127) * light) >> 7);

const part = (rgb: number, amount: number) =>
  ((((rgb & 0xff00ff) * amount) >> 8) & 0xff00ff) +
  ((((rgb & 0xff00) * amount) >> 8) & 0xff00);

export const blend = (over: number, under: number, transparency: number) =>
  part(over, 256 - transparency) + part(under, transparency);

export interface Texture {
  readonly isOpaque: boolean;
  /** 128 by 128. */
  readonly pixels: Int32Array;
}

export interface TextureSprite {
  readonly isOpaque: boolean;
  /** Wide and high, 64 or 128. */
  readonly size: number;
  readonly indexes: Uint8Array;
  readonly palette: ArrayLike<number>;
}

export const createTexture = (
  { isOpaque, size, indexes, palette }: TextureSprite,
  brightness: number,
): Texture => {
  if (size !== 64 && size !== 128)
    throw new RangeError(`A texture is ${size} pixels wide`);
  const colors = Int32Array.from(palette, (rgb) =>
    withBrightness(rgb, brightness),
  );
  const zoom = size === 64 ? 1 : 0;
  return {
    isOpaque,
    pixels: Int32Array.from({ length: 128 * 128 }, (_, i) => {
      const row = (i >> 7) >> zoom;
      const column = (i & 127) >> zoom;
      return at(colors, at(indexes, row * size + column));
    }),
  };
};
