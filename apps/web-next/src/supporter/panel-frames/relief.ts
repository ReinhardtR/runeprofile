/** Pixels the art reaches outside the panel. Vines need the room. */
export const OUTSET = 5;
const BAR = 7;
/** The middle of the bar, counted from the edge of the image. */
export const MID = OUTSET + (BAR - 1) / 2;
/** How far in from the edge anything is drawn. */
export const REACH = 24;

const LIGHT = [-0.46, -0.62, 0.64] as const;
const OUTLINE = [9, 8, 8] as const;
export const TURN = Math.PI * 2;

export type Rgb = readonly [number, number, number];
type Point = [x: number, y: number];
type Spot = { x: number; y: number };

export const rgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
export const mix = (a: Rgb, b: Rgb, amount: number): Rgb => [
  a[0] + (b[0] - a[0]) * amount,
  a[1] + (b[1] - a[1]) * amount,
  a[2] + (b[2] - a[2]) * amount,
];

/** Random numbers that come out the same for the same seed. */
export class Dice {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }
  between(min: number, max: number) {
    return min + this.next() * (max - min);
  }
  chance(odds: number) {
    return this.next() < odds;
  }
  pick<T>(options: readonly [T, ...T[]]) {
    return options[Math.floor(this.next() * options.length)] ?? options[0];
  }
  /** A smooth random line, from 0 to 1, with a bump every `size` pixels. */
  drift(length: number, size: number) {
    const points = Array.from({ length: Math.ceil(length / size) + 2 }, () =>
      this.next(),
    );
    return (t: number) => {
      const at = Math.max(0, Math.min(points.length - 2, t / size));
      const i = Math.floor(at);
      const f = at - i;
      const [a, b] = [points[i] ?? 0, points[i + 1] ?? 0];
      return a + (b - a) * f * f * (3 - 2 * f);
    };
  }
}

/** One side of the frame. `t` runs along it, `off` from its middle inwards. */
export type Side = {
  index: number;
  length: number;
  at: (t: number, off: number) => Point;
};

/**
 * A picture built from shapes with a height. Light, shadows and outlines are
 * worked out from those heights, which is what gives the frames their depth.
 */
export class Relief {
  /** Top, right, bottom and left. */
  readonly sides: readonly [Side, Side, Side, Side];
  /** From the top left, clockwise. */
  readonly corners: (Spot & { sx: number; sy: number })[];

  private readonly z: Float32Array;
  private readonly normals: Float32Array;
  private readonly colors: Float32Array;
  private readonly isFlat: Uint8Array;

  readonly width: number;
  readonly height: number;
  readonly dice: Dice;

  constructor(width: number, height: number, dice: Dice) {
    this.width = width;
    this.height = height;
    this.dice = dice;
    const count = width * height;
    this.z = new Float32Array(count).fill(-1);
    this.normals = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.isFlat = new Uint8Array(count);

    const [right, bottom] = [width - 1 - MID, height - 1 - MID];
    this.sides = [
      { index: 0, length: width, at: (t, off) => [t, MID + off] },
      { index: 1, length: height, at: (t, off) => [right - off, t] },
      { index: 2, length: width, at: (t, off) => [t, bottom - off] },
      { index: 3, length: height, at: (t, off) => [MID + off, t] },
    ];
    this.corners = [
      { x: MID, y: MID, sx: 1, sy: 1 },
      { x: right, y: MID, sx: -1, sy: 1 },
      { x: right, y: bottom, sx: -1, sy: -1 },
      { x: MID, y: bottom, sx: 1, sy: -1 },
    ];
  }

  put(
    [px, py]: Point,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    color: Rgb,
    isFlat = false,
  ) {
    const [x, y] = [Math.round(px), Math.round(py)];
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const i = y * this.width + x;
    if (z <= (this.z[i] ?? -1)) return;
    this.z[i] = z;
    this.normals.set([nx, ny, nz], i * 3);
    this.colors.set(color, i * 3);
    this.isFlat[i] = isFlat ? 1 : 0;
  }

  /** A mark without any light on it, like something carved or glowing. */
  mark(point: Point, z: number, color: Rgb) {
    this.put(point, z, 0, 0, 1, color, true);
  }

  ball([cx, cy]: Point, cz: number, r: number, color: Rgb) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const [dx, dy] = [x - cx, y - cy];
        const left = r * r - dx * dx - dy * dy;
        if (left < 0) continue;
        const dz = Math.sqrt(left);
        this.put([x, y], cz + dz, dx / r, dy / r, dz / r, color);
      }
  }

  /** Pointed at both ends and folded along the middle. */
  leaf(
    [cx, cy]: Point,
    z: number,
    angle: number,
    length: number,
    width: number,
    color: Rgb,
  ) {
    const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
    for (let y = Math.floor(cy - length); y <= cy + length; y++)
      for (let x = Math.floor(cx - length); x <= cx + length; x++) {
        const u = (x - cx) * ux + (y - cy) * uy;
        const v = (y - cy) * ux - (x - cx) * uy;
        if (u < -0.3 || u > length) continue;
        const along = Math.pow((u + 0.3) / (length + 0.3), 0.75);
        if (Math.abs(v) > width * Math.sin(Math.PI * along)) continue;
        const fold = Math.sign(v) * 0.6;
        this.put(
          [x, y],
          z - Math.abs(v) * 0.4,
          -uy * fold,
          ux * fold,
          0.8,
          color,
        );
      }
  }

  /** The bar all around. `heights` go from its outer to its inner side. */
  bar(heights: number[], color: (t: number, d: number, side: Side) => Rgb) {
    for (const side of this.sides)
      for (let t = OUTSET; t < side.length - OUTSET; t++)
        for (let d = 0; d < BAR; d++) {
          // Mitred, so the sides meet at an angle in the corners.
          if (Math.min(t, side.length - 1 - t) - OUTSET < d) continue;
          const slope = ((heights[d - 1] ?? 0) - (heights[d + 1] ?? 0)) / 2;
          const length = Math.hypot(slope, 1.2);
          const point = side.at(t, d - (BAR - 1) / 2);
          const [ox, oy] = side.at(t, 0);
          const [ix, iy] = side.at(t, 1);
          this.put(
            point,
            heights[d] ?? 0,
            ((ix - ox) * slope) / length,
            ((iy - oy) * slope) / length,
            1.2 / length,
            color(t, d, side),
          );
        }
  }

  render(): Uint8ClampedArray<ArrayBuffer> {
    const { width, height, z } = this;
    const out = new Uint8ClampedArray(width * height * 4);
    const heightAt = (x: number, y: number) =>
      x < 0 || y < 0 || x >= width || y >= height
        ? -1
        : (z[y * width + x] ?? -1);

    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const isInside =
          x >= REACH && x < width - REACH && y >= REACH && y < height - REACH;
        if (isInside) {
          x = width - REACH - 1;
          continue;
        }
        const i = y * width + x;
        const own = z[i] ?? -1;
        const isEmpty = own < 0;

        let isShaded = false;
        for (let step = 1; step <= 4; step++)
          if (
            heightAt(x - step, y - step) >
            Math.max(0, own) + step * 1.3 + 0.4
          )
            isShaded = true;
        const highest = Math.max(
          heightAt(x - 1, y),
          heightAt(x + 1, y),
          heightAt(x, y - 1),
          heightAt(x, y + 1),
        );

        if (isEmpty) {
          if (highest >= 0) out.set([...OUTLINE, 255], i * 4);
          else if (isShaded) out.set([0, 0, 0, 110], i * 4);
          continue;
        }

        let light = 1;
        if (!this.isFlat[i]) {
          const lit = Math.max(
            0,
            (this.normals[i * 3] ?? 0) * LIGHT[0] +
              (this.normals[i * 3 + 1] ?? 0) * LIGHT[1] +
              (this.normals[i * 3 + 2] ?? 0) * LIGHT[2],
          );
          // Steps of light instead of a smooth ramp, as in the game's sprites.
          light = 0.36 + (Math.round(lit * 6) / 6) * 0.8;
          if (isShaded) light *= 0.62;
          if (highest > own + 1.6) light *= 0.6;
        }
        for (let c = 0; c < 3; c++)
          out[i * 4 + c] = (this.colors[i * 3 + c] ?? 0) * light;
        out[i * 4 + 3] = 255;
      }
    return out;
  }
}
