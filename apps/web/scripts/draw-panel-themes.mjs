// Draws the supporter panel themes: node apps/web/scripts/draw-panel-themes.mjs
// Everything here is our own drawing, never game art or another pack's. Each
// theme replaces every sprite in core/assets/osrs, so the pieces match.
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const OUT = new URL("../src/core/assets/panel-themes/", import.meta.url);

/* ---------- canvas ---------- */

const hex = (color) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const scaleColor = (color, amount) =>
  "#" +
  hex(color)
    .map((c) => Math.max(0, Math.min(255, Math.round(c * amount))))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("");

class Sprite {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.pixels = new Map();
  }
  set(x, y, color) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height || !color) return;
    this.pixels.set(y * this.width + x, color);
  }
  get(x, y) {
    return this.pixels.get(y * this.width + x);
  }
  /** One character per pixel; anything not in `colors` is left alone. */
  stamp(rows, colors, left, top) {
    rows.forEach((row, y) =>
      [...row].forEach((c, x) => this.set(left + x, top + y, colors[c])),
    );
  }
  save(path, scale) {
    const w = this.width * scale;
    const rows = [];
    for (let y = 0; y < this.height * scale; y++) {
      rows.push(0);
      for (let x = 0; x < w; x++) {
        const color = this.get(Math.floor(x / scale), Math.floor(y / scale));
        rows.push(...(color ? [...hex(color), 255] : [0, 0, 0, 0]));
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(w, 0);
    header.writeUInt32BE(this.height * scale, 4);
    header.set([8, 6, 0, 0, 0], 8);
    writeFileSync(
      new URL(path, OUT),
      Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(Buffer.from(rows), { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
      ]),
    );
  }
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

const hash = (x, y, seed) => {
  let h = (x * 374761393 + y * 668265263 + seed * 974711) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
};

/* ---------- frame ----------
 * Themes stay quiet: one color family, a plain dark bar as thick as the
 * default one, and a few small bright pixels in the top corners only.
 */
const CORNER = 24;
const EDGE = 24;
const BAR = 7;
const SIZE = CORNER * 2 + EDGE;
const OUTLINE = "#070606";

function drawFrame({ metal, corner }) {
  const shades = [0, 1.05, 0.8, 0.72, 0.64, 0.48, 0];
  const bar = (d, along) =>
    shades[d]
      ? scaleColor(metal, shades[d] * (0.95 + hash(along >> 2, d, 1) * 0.1))
      : OUTLINE;

  const drawCorner = (isTop) => {
    const sprite = new Sprite(CORNER, CORNER);
    for (let y = 0; y < CORNER; y++)
      for (let x = 0; x < CORNER; x++) {
        const d = Math.min(x, y);
        if (d < BAR) sprite.set(x, y, bar(d, Math.max(x, y)));
      }
    // A slightly raised bracket, cut off at an angle.
    for (let y = 1; y < BAR - 1; y++)
      for (let x = 1; x < BAR + 3; x++) {
        if (x + y > BAR + 3) continue;
        const color =
          x + y === BAR + 3
            ? scaleColor(metal, 0.45)
            : scaleColor(metal, y === 1 || x === 1 ? 1.35 : 1);
        sprite.set(x, y, color);
        sprite.set(y, x, color);
      }
    sprite.pixels.delete(0);
    if (isTop) corner(sprite);
    return sprite;
  };

  const frame = new Sprite(SIZE, SIZE);
  const last = SIZE - 1;
  const [top, bottom] = [drawCorner(true), drawCorner(false)];
  for (let y = 0; y < CORNER; y++) {
    for (let x = 0; x < CORNER; x++) {
      frame.set(x, y, top.get(x, y));
      frame.set(last - x, y, top.get(x, y));
      frame.set(x, last - y, bottom.get(x, y));
      frame.set(last - x, last - y, bottom.get(x, y));
    }
    if (y >= BAR) continue;
    for (let x = 0; x < EDGE; x++) {
      const color = bar(y, x);
      frame.set(CORNER + x, y, color);
      frame.set(CORNER + x, last - y, color);
      frame.set(y, CORNER + x, color);
      frame.set(last - y, CORNER + x, color);
    }
  }
  return frame;
}

/* ---------- themes ---------- */

const THEMES = {
  // The site's own colors: indigo steel with gold rivets.
  royal: {
    stone: "#20212e",
    metal: "#3b3e60",
    accent: "#c9a04a",
    corner(c) {
      const gold = { l: "#f0d08a", m: "#c9a04a", d: "#7d5f24" };
      c.stamp([".l.", "lmd", ".d."], gold, 2, 2);
      c.stamp(["lm", "md"], gold, 13, 3);
      c.stamp(["lm", "md"], gold, 3, 13);
    },
  },

  // Cooling rock, with a crack that still glows.
  molten: {
    stone: "#28201d",
    metal: "#4a3932",
    accent: "#d9743a",
    corner(c) {
      const heat = { a: "#ffb066", b: "#d9632a", c: "#8a3d1c", d: "#5c3022" };
      c.stamp(
        [
          "...........cd..",
          ".bab...bbcc....",
          ".aabbbb........",
          ".bb............",
          "..b............",
          "..b............",
          ".bc............",
          ".c.............",
          ".cc............",
          "..d............",
        ],
        heat,
        1,
        1,
      );
    },
  },

  // Slate, with a few small runes cut into it.
  arcane: {
    stone: "#1d232c",
    metal: "#36465a",
    accent: "#7fb2dd",
    corner(c) {
      c.stamp(["#.#", "##.", "#.#"], { "#": "#a9d4f5" }, 2, 2);
      c.stamp([".#.", "###", "#.."], { "#": "#6f9fc8" }, 12, 2);
      c.stamp(["##.", ".#.", ".##"], { "#": "#6f9fc8" }, 2, 12);
      c.stamp(["#..", "###", "..#"], { "#": "#4d6d8c" }, 19, 2);
    },
  },

  // Mossy wood with one thin vine.
  overgrown: {
    stone: "#22261d",
    metal: "#3f4933",
    accent: "#8fb56a",
    corner(c) {
      c.stamp(
        [
          "........l............",
          "..ll...llv.....l.....",
          ".vlvvv..v.vv..vl.....",
          ".v...vvv....vv..vv...",
          "vl......l............",
          "llv..................",
          ".v...................",
          ".v...................",
          "..v..................",
          ".lv..................",
          "llv..................",
          ".v...................",
          "..v..................",
          "..v..................",
        ],
        { v: "#64813f", l: "#a3c97a" },
        1,
        1,
      );
    },
  },

  // Dusty brown, with a small skull on each corner.
  bone: {
    stone: "#26221e",
    metal: "#50473a",
    accent: "#cdbf9d",
    corner(c) {
      c.stamp(
        [
          ".ooooooo.",
          "ooWWWWwoo",
          "oWWWWWwwo",
          "oWooWoowo",
          "oWooWoowo",
          "ooWWoWwoo",
          ".oWwWwdo.",
          ".oWoWodo.",
          "..ooooo..",
        ],
        { o: "#14100c", W: "#d9ccac", w: "#b3a47f", d: "#8a7c5c" },
        0,
        0,
      );
    },
  },

  // Dark briar with a couple of glowing seeds.
  void: {
    stone: "#231f2b",
    metal: "#43364f",
    accent: "#a986cc",
    corner(c) {
      const seed = { p: "#8a5cc0", P: "#dcc2f7", v: "#2a2033" };
      c.stamp([".p.", "pPp", ".p."], seed, 2, 2);
      c.stamp(["v....v", ".vvvv."], seed, 7, 3);
      c.stamp(["v.", ".v", ".v", ".v", "v."], seed, 3, 7);
      c.stamp(["pP", "pp"], seed, 14, 3);
      c.stamp(["Pp", "pp"], seed, 3, 13);
    },
  },

  // Dark cherry wood with a few fallen petals.
  blossom: {
    stone: "#2f2325",
    metal: "#5c3f44",
    accent: "#e3a9b4",
    corner(c) {
      const flower = [".p.", "pyp", ".p."];
      const colors = { p: "#f0bcc6", y: "#fff1e6", q: "#c98592" };
      c.stamp(flower, colors, 2, 2);
      c.stamp(flower, colors, 11, 3);
      c.stamp([".q", "qp"], colors, 18, 2);
      c.stamp([".p", "pq"], colors, 3, 11);
      c.stamp(["q"], colors, 4, 17);
    },
  },
};

/* ---------- the smaller pieces ---------- */

function drawStone(color) {
  const size = 96;
  const stone = new Sprite(size, size);
  const at = (x, y, cells, seed) => {
    const wrap = (n) => ((n % cells) + cells) % cells;
    const [gx, gy] = [(x / size) * cells, (y / size) * cells];
    const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
    const [tx, ty] = [gx - ix, gy - iy].map((t) => t * t * (3 - 2 * t));
    const v = (dx, dy) => hash(wrap(ix + dx), wrap(iy + dy), seed);
    const top = v(0, 0) + (v(1, 0) - v(0, 0)) * tx;
    const bottom = v(0, 1) + (v(1, 1) - v(0, 1)) * tx;
    return top + (bottom - top) * ty;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const light = at(x, y, 6, 1) * 0.16 + at(x, y, 16, 2) * 0.12;
      stone.set(x, y, scaleColor(color, 0.82 + light + hash(x, y, 3) * 0.09));
    }
  return stone;
}

/** The flat tile behind each skill. */
function drawButton(metalColor, light) {
  const [w, h] = [64, 30];
  const button = new Sprite(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (d === 0 && (x === 0 || x === w - 1) && (y === 0 || y === h - 1))
        continue;
      const isLit = x === 1 || y === 1;
      const amount =
        d === 0
          ? 0.2
          : d === 1
            ? isLit
              ? 1.25
              : 0.6
            : 0.6 + hash(x, y, 5) * 0.05;
      button.set(x, y, scaleColor(metalColor, amount * light));
    }
  return button;
}

/** A thin frame with metal corners, for tabs and small buttons. */
function drawPlate(metalColor, accent) {
  const size = 27;
  const plate = new Sprite(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [cx, cy] = [Math.min(x, size - 1 - x), Math.min(y, size - 1 - y)];
      const d = Math.min(cx, cy);
      const reach = cx + cy;
      if (reach === 0) continue;
      if (d === 0 || reach === 1) plate.set(x, y, "#050505");
      else if (reach < 7)
        plate.set(
          x,
          y,
          reach < 4 ? scaleColor(accent, 0.75) : scaleColor(metalColor, 1.25),
        );
      else if (reach === 7) plate.set(x, y, "#050505");
      else if (d === 1) plate.set(x, y, metalColor);
      else if (d === 2) plate.set(x, y, "#050505");
    }
  return plate;
}

function drawScroll(name, metalColor, accent) {
  const track = new Sprite(16, 5);
  const shades = [0.15, 0.35, 0.45, 0.5];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 16; x++)
      track.set(x, y, scaleColor(metalColor, shades[Math.min(x, 15 - x, 3)]));
  track.save(`${name}/scroll-track.png`, 1);

  const box = (height) => {
    const sprite = new Sprite(16, height);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < 16; x++) {
        const d = Math.min(x, y, 15 - x, height - 1 - y);
        const isLit = x === 1 || y === 1;
        sprite.set(
          x,
          y,
          d === 0
            ? "#050505"
            : scaleColor(metalColor, d === 1 ? (isLit ? 1.6 : 0.65) : 1.05),
        );
      }
    return sprite;
  };
  box(15).save(`${name}/scroll-thumb.png`, 1);
  for (const direction of ["up", "down"]) {
    const arrow = box(16);
    for (let row = 0; row < 5; row++)
      for (let x = 7 - row; x <= 8 + row; x++)
        arrow.set(x, direction === "up" ? 5 + row : 10 - row, accent);
    arrow.save(`${name}/scroll-${direction}.png`, 1);
  }
}

for (const [name, theme] of Object.entries(THEMES)) {
  mkdirSync(new URL(name, OUT), { recursive: true });
  // At 3x, so it stays sharp when drawn at one and a half times its size.
  drawFrame(theme).save(`${name}/frame.png`, 3);
  drawPlate(theme.metal, theme.accent).save(`${name}/plate.png`, 3);
  drawStone(theme.stone).save(`${name}/stone.png`, 1);
  drawButton(theme.metal, 1).save(`${name}/button.png`, 1);
  drawButton(theme.metal, 1.25).save(`${name}/button-hover.png`, 1);
  drawScroll(name, theme.metal, theme.accent);
}
