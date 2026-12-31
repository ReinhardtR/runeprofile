import { chunk, encode } from "./png";

const PALETTE = 3;

export type PaletteImage = {
  /** r,g,b,a per color, with the see-through ones first */
  palette: Uint8Array;
  /** The color of every pixel */
  pixels: Uint8Array;
};

type Color = { rgba: readonly number[]; count: number };

const CHANNELS = [0, 1, 2, 3];

const countOf = (colors: Color[]) =>
  colors.reduce((sum, { count }) => sum + count, 0);

/** The channel in which these colors differ most, and by how much. */
function widest(colors: Color[]) {
  let best = { channel: 0, range: 0 };
  for (const channel of CHANNELS) {
    let min = 255;
    let max = 0;
    for (const { rgba } of colors) {
      min = Math.min(min, rgba[channel]!);
      max = Math.max(max, rgba[channel]!);
    }
    const range = max - min;
    if (range > best.range) best = { channel, range };
  }
  return best;
}

/** In two, with about as many pixels on both sides. */
function split(colors: Color[], channel: number): [Color[], Color[]] {
  const sorted = colors.toSorted((a, b) => a.rgba[channel]! - b.rgba[channel]!);
  const half = countOf(sorted) / 2;
  let end = 1;
  let count = sorted[0]!.count;
  while (end < sorted.length - 1 && count < half) count += sorted[end++]!.count;
  return [sorted.slice(0, end), sorted.slice(end)];
}

function average(colors: Color[]) {
  const total = countOf(colors);
  return CHANNELS.map((channel) =>
    Math.round(
      colors.reduce((sum, c) => sum + c.rgba[channel]! * c.count, 0) / total,
    ),
  );
}

/**
 * Brings an image down to a few colors, at most 256, with a median cut: the
 * group of colors that differs most is split until there are enough groups.
 */
export function toPalette(
  rgba: Uint8ClampedArray,
  maxColors: number,
): PaletteImage {
  const view = new DataView(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  // What can't be seen is one color.
  const keys = Uint32Array.from({ length: rgba.length / 4 }, (_, i) =>
    rgba[i * 4 + 3] === 0 ? 0 : view.getUint32(i * 4),
  );
  const colors = new Map<number, Color>();
  for (const key of keys) {
    const known = colors.get(key);
    if (known) known.count++;
    else {
      const bytes = [
        key >>> 24,
        (key >>> 16) & 255,
        (key >>> 8) & 255,
        key & 255,
      ];
      colors.set(key, { rgba: bytes, count: 1 });
    }
  }

  const groups = [[...colors.values()]];
  while (groups.length < maxColors) {
    let worst = { index: -1, channel: 0, spread: 0 };
    groups.forEach((group, index) => {
      const { channel, range } = widest(group);
      const spread = range * Math.sqrt(countOf(group));
      if (spread > worst.spread) worst = { index, channel, spread };
    });
    if (worst.index < 0) break;
    groups.push(...split(groups.splice(worst.index, 1)[0]!, worst.channel));
  }

  const palette = groups
    .map((group) => ({ group, color: average(group) }))
    .sort((a, b) => a.color[3]! - b.color[3]!);
  const indexes = new Map(
    palette.flatMap(({ group }, index) =>
      group.map((color) => [color, index] as const),
    ),
  );
  return {
    palette: Uint8Array.from(palette.flatMap(({ color }) => color)),
    pixels: Uint8Array.from(keys, (key) => indexes.get(colors.get(key)!)!),
  };
}

/**
 * As `encodePng`, with only a few colors, at most 256. A small picture is about a
 * third of the size with 64.
 */
export function encodePalettePng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxColors: number,
): Promise<Uint8Array> {
  const { palette, pixels } = toPalette(rgba, maxColors);
  // The see-through ones come first. What isn't in this chunk is opaque.
  const alphas = palette.filter((byte, i) => i % 4 === 3 && byte < 255);
  return encode({
    width,
    height,
    colorType: PALETTE,
    pixels,
    chunks: [
      chunk(
        "PLTE",
        palette.filter((_, i) => i % 4 !== 3),
      ),
      ...(alphas.length > 0 ? [chunk("tRNS", alphas)] : []),
    ],
  });
}
