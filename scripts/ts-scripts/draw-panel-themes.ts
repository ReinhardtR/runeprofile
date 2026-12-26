import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

import type { PanelTheme } from "@runeprofile/runescape";

import {
  Dice,
  type Rgb,
  mix,
  rgb,
} from "../../apps/web/src/features/supporter/panel-frames/relief";

// Draws everything in a supporter's panel theme except the frame, which depends
// on the panel's size and is drawn in the browser. Writes the images and the
// stylesheet that uses them. Run it after changing a theme's materials below.

const WEB = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../apps/web/src",
);
const IMAGES = path.join(WEB, "core/assets/osrs/themes");

/**
 * What a theme is made of. The parts inside a panel share one dark material,
 * and the accent is kept for the few small things you can click.
 */
type Material = {
  stone: string;
  metal: string;
  accent: string;
  texture?: "wood";
};

const MATERIALS: Record<PanelTheme, Material> = {
  iron: { stone: "#1f1f20", metal: "#48484b", accent: "#909096" },
  timber: {
    stone: "#231e1a",
    metal: "#4c3e31",
    accent: "#a08e74",
    texture: "wood",
  },
  masonry: { stone: "#21211f", metal: "#4c4b45", accent: "#9b988c" },
  gilded: { stone: "#1e1e20", metal: "#3b3a3e", accent: "#b0904e" },
  rope: { stone: "#221f1b", metal: "#51483b", accent: "#a08e6e" },
  overgrown: { stone: "#1f211c", metal: "#414539", accent: "#83935f" },
  briar: { stone: "#201d1f", metal: "#463d41", accent: "#937f81" },
  blossom: {
    stone: "#231e1d",
    metal: "#4b3f39",
    accent: "#bd9b9f",
    texture: "wood",
  },
  bone: { stone: "#211e1b", metal: "#484239", accent: "#a89c7f" },
  basalt: { stone: "#201d1d", metal: "#403b3a", accent: "#a85c3e" },
  runestone: { stone: "#1d1f22", metal: "#41464c", accent: "#7f9bb0" },
};

const BLACK: Rgb = [8, 8, 8];
const lit = (color: Rgb, light: number): Rgb => mix([0, 0, 0], color, light);
const css = (color: Rgb) => `rgb(${color.map(Math.round).join(" ")})`;

type Paint = (x: number, y: number) => Rgb | undefined;

async function sprite(
  name: string,
  width: number,
  height: number,
  scale: number,
  at: Paint,
) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const color = at(x, y);
      if (color)
        pixels.set([...color.map(Math.round), 255], (y * width + x) * 4);
    }
  const file = `${name}.webp`;
  await sharp(pixels, { raw: { width, height, channels: 4 } })
    .resize(width * scale, height * scale, { kernel: "nearest" })
    .webp({ lossless: true, effort: 6 })
    .toFile(path.join(IMAGES, file));
  // Every visitor downloads the stylesheet, so the large ones stay out of it.
  const query = width === STONE_SIZE ? "?no-inline" : "";
  return `url("~/core/assets/osrs/themes/${file}${query}")`;
}

/** A flat tile: dark outline, thin lighter rim, and a soft fold halfway. */
function tile(
  width: number,
  height: number,
  fill: Rgb,
  rim: Rgb,
  hasFold = true,
): Paint {
  return (x, y) => {
    const [dx, dy] = [Math.min(x, width - 1 - x), Math.min(y, height - 1 - y)];
    if (dx + dy === 0) return undefined;
    if (dx === 0 || dy === 0 || dx + dy === 2) return BLACK;
    if (dx === 1 || dy === 1 || dx + dy === 4)
      return lit(rim, x === 1 || y === 1 ? 1.15 : 0.8);
    if (!hasFold) return fill;
    return lit(fill, y < height / 2 ? 1.08 : 0.94);
  };
}

/** The fill of a panel. Barely there, and it repeats without a seam. */
function stonePaint(stone: Rgb, texture: Material["texture"]): Paint {
  const dice = new Dice(7);
  const isWood = texture === "wood";
  // Boards run sideways: long smooth streaks instead of patches.
  const [cellX, cellY] = isWood ? [64, 2] : [8, 8];
  const [columns, rows] = [STONE_SIZE / cellX, STONE_SIZE / cellY];
  const values = Array.from({ length: columns * rows }, () => dice.next());
  const value = (cx: number, cy: number) =>
    values[(cy % rows) * columns + (cx % columns)]!;
  const smooth = (f: number) => f * f * (3 - 2 * f);
  return (x, y) => {
    const [cx, cy] = [Math.floor(x / cellX), Math.floor(y / cellY)];
    const [fx, fy] = [smooth((x % cellX) / cellX), smooth((y % cellY) / cellY)];
    const top = value(cx, cy) * (1 - fx) + value(cx + 1, cy) * fx;
    const bottom = value(cx, cy + 1) * (1 - fx) + value(cx + 1, cy + 1) * fx;
    const patch = top * (1 - fy) + bottom * fy;
    return lit(stone, 0.94 + patch * 0.08 + dice.next() * 0.06);
  };
}
const STONE_SIZE = 128;

async function drawKit(theme: PanelTheme) {
  const { texture, ...colors } = MATERIALS[theme];
  const [stone, metal, accent] = [
    // Only a hint of the theme, or it colors the whole profile.
    mix(rgb(colors.stone), [30, 30, 30], 0.4),
    rgb(colors.metal),
    rgb(colors.accent),
  ];
  const fill = mix(stone, metal, 0.3);
  const hovered = mix(stone, metal, 0.6);

  const arrow = (isUp: boolean): Paint => {
    const box = tile(16, 16, fill, metal);
    return (x, y) => {
      const row = isUp ? y - 5 : 10 - y;
      const isArrow = row >= 0 && row < 5 && x >= 7 - row && x <= 8 + row;
      return isArrow ? lit(accent, row === 4 ? 0.8 : 1) : box(x, y);
    };
  };

  /** Metal corners with an accent cap, and a thin line between them. */
  const plate: Paint = (x, y) => {
    const [cx, cy] = [Math.min(x, 26 - x), Math.min(y, 26 - y)];
    const [reach, d] = [cx + cy, Math.min(cx, cy)];
    if (reach === 0) return undefined;
    if (d === 0 || reach === 1) return BLACK;
    if (reach < 4) return lit(accent, 0.85);
    if (reach < 7) return lit(metal, 1.15);
    if (reach === 7 || d === 2) return BLACK;
    return d === 1 ? metal : undefined;
  };

  const [stoneUrl, plateUrl, track, thumb, scrollUp, scrollDown] =
    await Promise.all([
      sprite(
        `${theme}-stone`,
        STONE_SIZE,
        STONE_SIZE,
        1,
        stonePaint(stone, texture),
      ),
      sprite(`${theme}-plate`, 27, 27, 3, plate),
      sprite(`${theme}-track`, 16, 4, 1, (x) =>
        lit(stone, [0.3, 0.55, 0.65][Math.min(x, 15 - x)] ?? 0.72),
      ),
      // The part you grab is the lightest, so it stands out on the track.
      sprite(
        `${theme}-thumb`,
        16,
        16,
        1,
        tile(16, 16, mix(metal, accent, 0.05), mix(metal, accent, 0.4), false),
      ),
      sprite(`${theme}-up`, 16, 16, 1, arrow(true)),
      sprite(`${theme}-down`, 16, 16, 1, arrow(false)),
    ]);

  return {
    "--osrs-stone": stoneUrl,
    "--osrs-stone-color": css(stone),
    "--osrs-tile-top": css(lit(fill, 1.08)),
    "--osrs-tile-bottom": css(lit(fill, 0.94)),
    "--osrs-tile-hover-top": css(lit(hovered, 1.08)),
    "--osrs-tile-hover-bottom": css(lit(hovered, 0.94)),
    "--osrs-tile-rim": css(metal),
    "--osrs-plate": plateUrl,
    "--osrs-scroll-track": track,
    "--osrs-scroll-thumb": thumb,
    "--osrs-scroll-up": scrollUp,
    "--osrs-scroll-down": scrollDown,
    "--osrs-border": css(lit(metal, 1.25)),
    "--osrs-dark-border": css(metal),
    "--osrs-tab": css(lit(stone, 0.8)),
    "--osrs-tab-selected": css(fill),
  };
}

rmSync(IMAGES, { recursive: true, force: true });
mkdirSync(IMAGES, { recursive: true });
const rules: string[] = [];
for (const theme of Object.keys(MATERIALS) as PanelTheme[]) {
  const variables = Object.entries(await drawKit(theme));
  rules.push(
    `[data-panel-theme="${theme}"] {\n${variables.map(([name, value]) => `  ${name}: ${value};\n`).join("")}}\n`,
  );
}
writeFileSync(
  path.join(WEB, "features/supporter/panel-themes.css"),
  `/* Generated by scripts/ts-scripts/draw-panel-themes.ts. */\n${rules.join("\n")}`,
);
