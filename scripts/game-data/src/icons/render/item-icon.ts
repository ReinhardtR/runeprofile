// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.
import type { Image } from "../png.ts";
import type { Texture } from "./colors.ts";
import { COSINE, SINE, drawModel, heightOf } from "./draw-model.ts";
import { at, divide } from "./ints.ts";
import { type Item, type Items, findItem, findStackVariant } from "./items.ts";
import type { Model } from "./model.ts";
import { HEIGHT, WIDTH } from "./triangles.ts";

export interface Artwork {
  readonly items: Items;
  readonly models: ReadonlyMap<number, Model>;
  readonly textures: ReadonlyMap<number, Texture>;
  readonly palette: Int32Array;
}

const OUTLINE = 1;
const SHADOW = 0x302020;

/** The picture an item is drawn on, or that is drawn on it. */
const findLinked = (item: Item) => {
  if (item.noteTemplate !== -1)
    return { place: "note", id: item.noteLinkedItem } as const;
  if (item.noted3 !== -1) return { place: "over", id: item.noted2 } as const;
  if (item.placeholderTemplate !== -1)
    return { place: "under", id: item.placeholderLinkedItem } as const;
  return;
};

/** The models that `drawItem` needs. */
export const findModels = (
  items: Items,
  id: number,
  quantity: number,
): ReadonlyArray<number> => {
  const item = findStackVariant(items, findItem(items, id), quantity);
  const linked = findLinked(item);
  return [
    item.inventoryModel,
    ...(linked
      ? findModels(items, linked.id, linked.place === "note" ? 10 : quantity)
      : []),
  ];
};

const replaceAll = (
  values: Uint16Array,
  from: ReadonlyArray<number>,
  to: ReadonlyArray<number>,
) => {
  const replaced = values.slice();
  from.forEach((old, i) => {
    const wanted = old & 0xffff;
    const replacement = at(to, i);
    for (let k = 0; k < replaced.length; k++)
      if (replaced[k] === wanted) replaced[k] = replacement;
  });
  return replaced;
};

const dressModel = (model: Model, item: Item): Model => ({
  ...model,
  vertices: {
    x: model.vertices.x.map((x) => divide(x * item.resizeX, 128)),
    y: model.vertices.y.map((y) => divide(y * item.resizeY, 128)),
    z: model.vertices.z.map((z) => divide(z * item.resizeZ, 128)),
  },
  colors: replaceAll(model.colors, item.recolorFrom, item.recolorTo),
  textures: replaceAll(model.textures, item.retextureFrom, item.retextureTo),
});

const drawOver = (pixels: Int32Array, over: Int32Array) =>
  over.forEach((color, i) => {
    if (color !== 0) pixels[i] = color;
  });

const drawOutline = (pixels: Int32Array) => {
  const before = pixels.slice();
  const isFilled = (row: number, column: number) =>
    row >= 0 &&
    row < HEIGHT &&
    column >= 0 &&
    column < WIDTH &&
    before[row * WIDTH + column] !== 0;
  for (let row = 0; row < HEIGHT; row++)
    for (let column = 0; column < WIDTH; column++)
      if (
        !isFilled(row, column) &&
        (isFilled(row, column - 1) ||
          isFilled(row - 1, column) ||
          isFilled(row, column + 1) ||
          isFilled(row + 1, column))
      )
        pixels[row * WIDTH + column] = OUTLINE;
};

/** From the bottom right, so that a shadow has no shadow itself. */
const drawShadow = (pixels: Int32Array) => {
  for (let row = HEIGHT - 1; row > 0; row--)
    for (let column = WIDTH - 1; column > 0; column--) {
      const i = row * WIDTH + column;
      if (pixels[i] === 0 && pixels[i - WIDTH - 1] !== 0) pixels[i] = SHADOW;
    }
};

interface Style {
  readonly zoom: number;
  readonly hasOutline: boolean;
  readonly hasShadow: boolean;
}

const drawPixels = (
  artwork: Artwork,
  id: number,
  quantity: number,
  { zoom, hasOutline, hasShadow }: Style,
): Int32Array => {
  const { items, models, textures, palette } = artwork;
  const item = findStackVariant(items, findItem(items, id), quantity);
  const original = models.get(item.inventoryModel);
  if (!original) throw new RangeError(`No model ${item.inventoryModel}`);
  const model = dressModel(original, item);

  const pixels = new Int32Array(WIDTH * HEIGHT);
  const linked = findLinked(item);
  const linkedPixels =
    linked &&
    drawPixels(artwork, linked.id, linked.place === "note" ? 10 : quantity, {
      zoom: linked.place === "note" ? 1.5 : 1,
      hasOutline:
        linked.place === "note" || (linked.place === "over" && hasOutline),
      hasShadow: false,
    });
  if (linkedPixels && linked.place === "under") drawOver(pixels, linkedPixels);

  const distance = Math.trunc(item.zoom2d * zoom);
  const down = (distance * at(SINE, item.xan2d)) >> 16;
  const away = (distance * at(COSINE, item.xan2d)) >> 16;
  drawModel(
    model,
    { ambient: item.ambient + 64, contrast: item.contrast + 768 },
    {
      xAngle: item.xan2d,
      yAngle: item.yan2d,
      zAngle: item.zan2d,
      x: item.offsetX2d,
      y: divide(heightOf(model), 2) + down + item.offsetY2d,
      z: away + item.offsetY2d,
    },
    { pixels, palette, textures },
  );

  if (linkedPixels && linked.place === "over") drawOver(pixels, linkedPixels);
  if (hasOutline) drawOutline(pixels);
  if (hasShadow) drawShadow(pixels);
  if (linkedPixels && linked.place === "note") drawOver(pixels, linkedPixels);
  return pixels;
};

/** An item as the game shows it in the inventory. */
export const drawItem = (
  artwork: Artwork,
  id: number,
  quantity: number,
): Image => ({
  width: WIDTH,
  height: HEIGHT,
  pixels: drawPixels(artwork, id, quantity, {
    zoom: 1,
    hasOutline: true,
    hasShadow: true,
  }).map((rgb) => (rgb === 0 ? 0 : rgb | 0xff000000)),
});
