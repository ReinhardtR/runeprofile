import { inflateSync } from "node:zlib";
import { expect, it } from "vitest";

import { toPalette } from "./palette";
import { encodePalettePng } from "./png";

type Pixel = readonly [number, number, number, number];

const RED: Pixel = [255, 0, 0, 255];
const BLUE: Pixel = [0, 0, 255, 255];
const EDGE: Pixel = [0, 0, 255, 128];
const NOTHING: Pixel = [0, 0, 0, 0];

const imageOf = (pixels: ReadonlyArray<Pixel>) =>
  Uint8ClampedArray.from(pixels.flat());

const shown = (rgba: Uint8ClampedArray, maxColors: number) => {
  const { palette, pixels } = toPalette(rgba, maxColors);
  return [...pixels].map((i) => [...palette.subarray(i * 4, i * 4 + 4)]);
};

it("keeps every color when they fit", () => {
  const image = [RED, NOTHING, BLUE, EDGE, RED, RED];
  expect(shown(imageOf(image), 4)).toEqual(image);
  expect(toPalette(imageOf([RED, RED]), 64).palette).toHaveLength(4);
});

it("gives what can't be seen one color", () => {
  const image = imageOf([[9, 8, 7, 0], [1, 2, 3, 0], RED]);
  expect(shown(image, 64)).toEqual([NOTHING, NOTHING, RED]);
});

it("mixes the colors that look the most like each other", () => {
  const image = imageOf([[250, 0, 0, 255], [254, 0, 0, 255], BLUE, NOTHING]);
  expect(shown(image, 3)).toEqual([
    [252, 0, 0, 255],
    [252, 0, 0, 255],
    BLUE,
    NOTHING,
  ]);
});

it("never has more colors than asked for, and stays close", () => {
  const image = imageOf(
    Array.from({ length: 4096 }, (_, i) => [i % 256, i >> 4, 90, 255]),
  );
  const { palette } = toPalette(image, 64);
  expect(palette).toHaveLength(64 * 4);
  const off = shown(image, 64).flatMap((pixel, i) =>
    pixel.map((value, j) => Math.abs(value - image[i * 4 + j]!)),
  );
  expect(Math.max(...off)).toBeLessThan(40);
});

const chunksOf = (png: Uint8Array) => {
  const view = new DataView(png.buffer, png.byteOffset);
  const chunks: Record<string, Uint8Array> = {};
  for (let at = 8; at < png.length;) {
    const length = view.getUint32(at);
    const type = new TextDecoder().decode(png.subarray(at + 4, at + 8));
    chunks[type] = png.subarray(at + 8, at + 8 + length);
    at += 12 + length;
  }
  return chunks;
};

it("writes a PNG with a palette", async () => {
  const image = imageOf([RED, EDGE, NOTHING, BLUE]);
  const { IHDR, PLTE, tRNS, IDAT } = chunksOf(
    await encodePalettePng(image, 2, 2, 64),
  );
  expect([...IHDR!]).toEqual([0, 0, 0, 2, 0, 0, 0, 2, 8, 3, 0, 0, 0]);
  expect(tRNS).toHaveLength(2);
  const rows = inflateSync(IDAT!);
  expect([rows[0], rows[3]]).toEqual([0, 0]);
  const colors = [1, 2, 4, 5].map((at) => {
    const index = rows[at]!;
    const rgb = PLTE!.subarray(index * 3, index * 3 + 3);
    return [...rgb, tRNS![index] ?? 255];
  });
  expect(colors).toEqual([RED, EDGE, NOTHING, BLUE]);
});

it("says nothing of transparency when there is none", async () => {
  const chunks = chunksOf(await encodePalettePng(imageOf([RED]), 1, 1, 64));
  expect(Object.keys(chunks)).toEqual(["IHDR", "PLTE", "IDAT", "IEND"]);
});
