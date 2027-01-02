// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.
import { type Texture, blend } from "./colors.ts";
import { at, divide } from "./ints.ts";

export const WIDTH = 36;
export const HEIGHT = 32;
export const CENTER = 16;
export const ZOOM = 512;

export interface Corner {
  readonly x: number;
  readonly y: number;
  readonly light: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Brush {
  readonly pixels: Int32Array;
  readonly palette: Int32Array;
  /** Only faces that stick out of the icon are cut off at its sides. */
  readonly isClipped: boolean;
  /** 0 is solid, 255 almost invisible. */
  readonly transparency: number;
}

type DrawRow = (y: number, left: number, right: number) => void;

const X_BITS = 14;

const slope = (from: Corner, to: Corner) =>
  from.y === to.y ? 0 : divide((to.x - from.x) << X_BITS, to.y - from.y);

const findTop = (a: Corner, b: Corner, c: Corner) => {
  if (a.y <= b.y && a.y <= c.y) return [a, b, c] as const;
  return b.y <= c.y ? ([b, c, a] as const) : ([c, a, b] as const);
};

const limitRow = (y: number) => Math.max(0, Math.min(y, HEIGHT));

/** Finds from where to where every row of the triangle goes. */
const drawRows = (
  a: Corner,
  b: Corner,
  c: Corner,
  isClipped: boolean,
  drawRow: DrawRow,
) => {
  const [top, next, last] = findTop(a, b, c);
  const isNextHigher = Math.min(next.y, HEIGHT) < Math.min(last.y, HEIGHT);
  const middle = isNextHigher ? next : last;
  const start = limitRow(top.y);
  const turn = limitRow(middle.y);
  const end = limitRow(isNextHigher ? last.y : next.y);

  const toNext = slope(top, next);
  const toLast = slope(top, last);
  const between = slope(next, last);
  const looksAtTie = top === a || (top === b && isNextHigher);
  const isLastLeft =
    start !== turn || !looksAtTie
      ? toLast < toNext
      : isNextHigher
        ? toLast > between
        : between > toNext;
  const isLongLeft = isLastLeft === isNextHigher;
  const long = isNextHigher ? toLast : toNext;
  const short = isNextHigher ? toNext : toLast;

  for (let y = start; y < end; y++) {
    const longX = ((top.x << X_BITS) + (y - top.y) * long) >> X_BITS;
    const shortX =
      y < turn
        ? ((top.x << X_BITS) + (y - top.y) * short) >> X_BITS
        : ((middle.x << X_BITS) + (y - middle.y) * between) >> X_BITS;
    const from = isLongLeft ? longX : shortX;
    const to = isLongLeft ? shortX : longX;
    const left = isClipped ? Math.max(from, 0) : from;
    const right = isClipped ? Math.min(to, WIDTH) : to;
    if (left < right) drawRow(y, left, right);
  }
};

/** How light changes over the triangle, or nothing for one without a surface. */
const spreadLight = (a: Corner, b: Corner, c: Corner, bits: number) => {
  const area = ((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) | 0;
  if (area === 0) return;
  const toB = b.light - a.light;
  const toC = c.light - a.light;
  const perColumn = divide(
    (toB * (c.y - a.y) - toC * (b.y - a.y)) << bits,
    area,
  );
  const perRow = divide((toC * (b.x - a.x) - toB * (c.x - a.x)) << bits, area);
  const [top] = findTop(a, b, c);
  return {
    perColumn,
    at: (x: number, y: number) =>
      ((top.light << bits) +
        perColumn * (x - top.x + 1) +
        perRow * (y - top.y)) |
      0,
  };
};

export const fillSmooth = (
  { pixels, palette, isClipped, transparency }: Brush,
  a: Corner,
  b: Corner,
  c: Corner,
): void => {
  const light = spreadLight(a, b, c, 8);
  if (!light) return;
  drawRows(a, b, c, isClipped, (y, left, right) => {
    let color = light.at(left, y);
    for (let i = y * WIDTH + left; i < y * WIDTH + right; i++) {
      const rgb = at(palette, color >> 8);
      pixels[i] =
        transparency === 0 ? rgb : blend(rgb, at(pixels, i), transparency);
      color += light.perColumn;
    }
  });
};

const COPIES_NEXT_PIXEL = 254;

export const fillFlat = (
  { pixels, isClipped, transparency }: Brush,
  a: Corner,
  b: Corner,
  c: Corner,
  rgb: number,
): void =>
  drawRows(a, b, c, isClipped, (y, left, right) => {
    for (let i = y * WIDTH + left; i < y * WIDTH + right; i++) {
      if (transparency === 0) pixels[i] = rgb;
      else if (transparency === COPIES_NEXT_PIXEL)
        pixels[i] = at(pixels, i + 1);
      else pixels[i] = blend(rgb, at(pixels, i), transparency);
    }
  });

/** One of the three planes that lead from the screen to the texture. */
const plane = (first: number, perColumn: number, perRow: number) => ({
  start: first << 14,
  perColumn: (perColumn * 256) | 0,
  perRow: (perRow * 32) | 0,
});

type Plane = ReturnType<typeof plane>;

const STEP = 8;
const LAST_ROW = 127 << 7;

export const fillTexture = (
  { pixels, isClipped }: Brush,
  a: Corner,
  b: Corner,
  c: Corner,
  [origin, down, across]: readonly [Point, Point, Point],
  texture: Texture,
): void => {
  const light = spreadLight(a, b, c, 9);
  if (!light) return;

  const dx = origin.x - down.x;
  const dy = origin.y - down.y;
  const dz = origin.z - down.z;
  const ax = across.x - origin.x;
  const ay = across.y - origin.y;
  const az = across.z - origin.z;
  const { x, y, z } = origin;
  const vertical = plane(ax * y - x * ay, z * ay - az * y, az * x - ax * z);
  const horizontal = plane(dx * y - dy * x, dy * z - dz * y, dz * x - dx * z);
  const depth = plane(dy * ax - dx * ay, dz * ay - dy * az, az * dx - ax * dz);

  drawRows(a, b, c, isClipped, (row, left, right) => {
    const along = ({ start, perColumn, perRow }: Plane) =>
      (start + perRow * (row - CENTER) + (left - CENTER) * (perColumn >> 3)) |
      0;
    const verticalStart = along(vertical);
    const horizontalStart = along(horizontal);
    const depthStart = along(depth);
    const find = (step: number) => {
      const distance = (depthStart + step * depth.perColumn) >> X_BITS;
      if (distance === 0) return { v: 0, u: 0 };
      const v = divide(verticalStart + step * vertical.perColumn, distance);
      return {
        v: Math.max(0, Math.min(v, LAST_ROW)),
        u: divide(horizontalStart + step * horizontal.perColumn, distance),
      };
    };

    const rowLight = light.at(left, row);
    let from = find(0);
    for (let step = 0; step * STEP < right - left; step++) {
      const to = find(step + 1);
      const amount = (rowLight + step * STEP * light.perColumn) >> 8;
      const move =
        (((to.u - from.u) >> 3) + (((to.v - from.v) >> 3) << 18)) | 0;
      let position = ((from.v << 18) + from.u) | 0;
      const first = row * WIDTH + left + step * STEP;
      const until = Math.min(first + STEP, row * WIDTH + right);
      for (let i = first; i < until; i++) {
        const rgb = at(
          texture.pixels,
          (position & LAST_ROW) + (position >>> 25),
        );
        if (texture.isOpaque || rgb !== 0)
          pixels[i] =
            (((amount * (rgb & 0xff00)) & 0xff0000) +
              (((rgb & 0xff00ff) * amount) & 0xff00ff00)) >>
            8;
        position = (position + move) | 0;
      }
      from = to;
    }
  });
};
