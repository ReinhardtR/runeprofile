// Draws the supporter panel textures: node apps/web/scripts/draw-panel-textures.mjs
// Our own drawings, never game art. Kept about as dark as the default stone,
// so text stays readable on all of them.
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const SIZE = 96;
const OUT = new URL("../src/core/assets/textures/", import.meta.url);

const hash = (x, y, seed) => {
  let h = (x * 374761393 + y * 668265263 + seed * 974711) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};
const mod = (a, n) => ((a % n) + n) % n;
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;

/** Noise from 0 to 1 that repeats every SIZE pixels. */
function noise(x, y, cellsX, cellsY, seed) {
  const gx = (x / SIZE) * cellsX;
  const gy = (y / SIZE) * cellsY;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const at = (dx, dy) => hash(mod(ix + dx, cellsX), mod(iy + dy, cellsY), seed);
  const tx = smooth(gx - ix);
  const ty = smooth(gy - iy);
  return mix(mix(at(0, 0), at(1, 0), tx), mix(at(0, 1), at(1, 1), tx), ty);
}
const layered = (x, y, cells, seed) =>
  (noise(x, y, cells, cells, seed) * 4 +
    noise(x, y, cells * 2, cells * 2, seed + 1) * 2 +
    noise(x, y, cells * 4, cells * 4, seed + 2)) /
  7;

const shade = ([r, g, b], amount) => [r * amount, g * amount, b * amount];
const grit = (x, y) => 0.94 + hash(x, y, 99) * 0.12;

const TEXTURES = {
  oak(x, y) {
    const plank = Math.floor(y / 24);
    const row = y % 24;
    const seam = mod(x + plank * 41, SIZE);
    if (row === 23 || seam === 0) return [13, 9, 7];
    const grain = noise(x, y, 4, 48, 7 + plank);
    const streak = noise(x, y, 3, 96, 31 + plank);
    let light = 0.72 + grain * 0.34 + streak * 0.24 + hash(plank, 0, 5) * 0.12;
    if (row === 0 || seam === 1) light *= 1.25;
    return shade([42, 30, 22], light * grit(x, y));
  },
  marble(x, y) {
    const bend = layered(x, y, 3, 3);
    const vein = Math.abs(noise(x + bend * 60, y + bend * 40, 3, 3, 12) - 0.5);
    const thin = Math.abs(noise(x - bend * 50, y + bend * 70, 5, 5, 23) - 0.5);
    const base = shade([25, 26, 31], 0.8 + bend * 0.45);
    const glow =
      Math.max(0, 1 - vein / 0.035) * 0.8 + Math.max(0, 1 - thin / 0.02) * 0.35;
    return base.map((c, i) => c + glow * [34, 35, 42][i]);
  },
  brick(x, y) {
    const row = Math.floor(y / 12);
    const offset = mod(x + (row % 2) * 12, SIZE);
    const column = Math.floor(offset / 24);
    const bx = offset % 24;
    const by = y % 12;
    if (bx === 23 || by === 11) return shade([13, 13, 13], grit(x, y));
    let light =
      0.78 + hash(column, row, 17) * 0.36 + layered(x, y, 8, 40) * 0.2;
    if (by === 0 || bx === 0) light *= 1.28;
    if (by === 10 || bx === 22) light *= 0.72;
    return shade([35, 33, 31], light * grit(x, y));
  },
  scales(x, y) {
    // Rows of round scales, each lying over the one below it.
    const w = 16;
    const h = 8;
    for (const step of [0, 1]) {
      const row = Math.floor(y / h) - step;
      const cx = mod(x + (mod(row, 2) * w) / 2, w) - w / 2 + 0.5;
      const cy = y - row * h;
      const d = Math.hypot(cx, (cy - 1) * 0.92) / 9.4;
      if (d > 1 && step === 0) continue;
      if (d > 0.88) return [14, 9, 9];
      const id = hash(
        Math.floor(mod(x + (mod(row, 2) * w) / 2, SIZE) / w),
        mod(row, SIZE / h),
        8,
      );
      const light = 0.62 + (cy / 16) * 0.75 + id * 0.18;
      return shade([48, 21, 20], light * grit(x, y));
    }
    return [14, 9, 9];
  },
  damask(x, y) {
    const u = mod(x, 32) - 16 + 0.5;
    const v = mod(y, 32) - 16 + 0.5;
    const d = Math.abs(u) + Math.abs(v);
    const weave = (x + y) % 2 ? 1 : 0.93;
    const cross = Math.min(Math.abs(u), Math.abs(v)) < 1 && d < 6;
    const petal = Math.hypot(Math.abs(u) - 4, Math.abs(v) - 4) < 2.2;
    const isGold = Math.abs(d - 16) < 0.8 || cross || petal;
    return shade(isGold ? [58, 46, 62] : [32, 23, 39], weave * grit(x, y));
  },
};

const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

for (const [name, draw] of Object.entries(TEXTURES)) {
  const rows = [];
  for (let y = 0; y < SIZE; y++) {
    rows.push(0);
    for (let x = 0; x < SIZE; x++) {
      // Steps of 3 keep it looking hand-placed, and the file small.
      for (const c of draw(x, y))
        rows.push(Math.min(255, Math.round(c / 3) * 3));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from(rows), { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  writeFileSync(new URL(`${name}.png`, OUT), png);
  console.log(name, png.length, "bytes");
}
