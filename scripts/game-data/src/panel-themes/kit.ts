import { Dice } from "../../../../apps/site/src/supporter/dice.ts";
import {
  type Rgb,
  mix,
  rgb,
} from "../../../../apps/site/src/supporter/panel-frames/relief.ts";
import type { Material } from "./materials.ts";

const BLACK: Rgb = [8, 8, 8];
const lit = (color: Rgb, light: number): Rgb => mix([0, 0, 0], color, light);
const css = (color: Rgb) => `rgb(${color.map(Math.round).join(" ")})`;

/** Nothing is transparent. */
type Paint = (x: number, y: number) => Rgb | undefined;

export interface Sprite {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** Every visitor downloads the stylesheet, so large ones stay out of it. */
  readonly isInline: boolean;
  readonly paint: Paint;
}

/** A flat tile: dark outline, thin lighter rim, and a soft fold halfway. */
const tile =
  (width: number, height: number, fill: Rgb, rim: Rgb, hasFold = true): Paint =>
  (x, y) => {
    const [dx, dy] = [Math.min(x, width - 1 - x), Math.min(y, height - 1 - y)];
    if (dx + dy === 0) return;
    if (dx === 0 || dy === 0 || dx + dy === 2) return BLACK;
    if (dx === 1 || dy === 1 || dx + dy === 4)
      return lit(rim, x === 1 || y === 1 ? 1.15 : 0.8);
    if (!hasFold) return fill;
    return lit(fill, y < height / 2 ? 1.08 : 0.94);
  };

const STONE_SIZE = 128;

/** The fill of a panel. Barely there, and it repeats without a seam. */
const stonePaint = (stone: Rgb, texture: Material["texture"]): Paint => {
  const dice = new Dice(7);
  // Boards run sideways: long smooth streaks instead of patches.
  const [cellX, cellY] = texture === "wood" ? [64, 2] : [8, 8];
  const [columns, rows] = [STONE_SIZE / cellX, STONE_SIZE / cellY];
  const values = Array.from({ length: columns * rows }, () => dice.next());
  const value = (cx: number, cy: number) =>
    values[(cy % rows) * columns + (cx % columns)] ?? 0;
  const smooth = (f: number) => f * f * (3 - 2 * f);
  return (x, y) => {
    const [cx, cy] = [Math.floor(x / cellX), Math.floor(y / cellY)];
    const [fx, fy] = [smooth((x % cellX) / cellX), smooth((y % cellY) / cellY)];
    const top = value(cx, cy) * (1 - fx) + value(cx + 1, cy) * fx;
    const bottom = value(cx, cy + 1) * (1 - fx) + value(cx + 1, cy + 1) * fx;
    const patch = top * (1 - fy) + bottom * fy;
    return lit(stone, 0.94 + patch * 0.08 + dice.next() * 0.06);
  };
};

const arrowPaint =
  (box: Paint, accent: Rgb, direction: "up" | "down"): Paint =>
  (x, y) => {
    const row = direction === "up" ? y - 5 : 10 - y;
    const isArrow = row >= 0 && row < 5 && x >= 7 - row && x <= 8 + row;
    return isArrow ? lit(accent, row === 4 ? 0.8 : 1) : box(x, y);
  };

/** Metal corners with an accent cap, and a thin line between them. */
const platePaint =
  (metal: Rgb, accent: Rgb): Paint =>
  (x, y) => {
    const [cx, cy] = [Math.min(x, 26 - x), Math.min(y, 26 - y)];
    const [reach, d] = [cx + cy, Math.min(cx, cy)];
    if (reach === 0) return;
    if (d === 0 || reach === 1) return BLACK;
    if (reach < 4) return lit(accent, 0.85);
    if (reach < 7) return lit(metal, 1.15);
    if (reach === 7 || d === 2) return BLACK;
    return d === 1 ? metal : undefined;
  };

/** Everything in a theme but the frame, which the browser draws to size. */
export const designKit = ({ texture, ...colors }: Material) => {
  // Only a hint of the theme, or it colors the whole profile.
  const stone = mix(rgb(colors.stone), [30, 30, 30], 0.4);
  const metal = rgb(colors.metal);
  const accent = rgb(colors.accent);
  const fill = mix(stone, metal, 0.3);
  const hovered = mix(stone, metal, 0.6);
  const box = tile(16, 16, fill, metal);

  const variables: Readonly<Record<string, string | Sprite>> = {
    "--osrs-stone": {
      name: "stone",
      width: STONE_SIZE,
      height: STONE_SIZE,
      scale: 1,
      isInline: false,
      paint: stonePaint(stone, texture),
    },
    "--osrs-stone-color": css(stone),
    "--osrs-tile-top": css(lit(fill, 1.08)),
    "--osrs-tile-bottom": css(lit(fill, 0.94)),
    "--osrs-tile-hover-top": css(lit(hovered, 1.08)),
    "--osrs-tile-hover-bottom": css(lit(hovered, 0.94)),
    "--osrs-tile-rim": css(metal),
    "--osrs-plate": {
      name: "plate",
      width: 27,
      height: 27,
      scale: 3,
      isInline: true,
      paint: platePaint(metal, accent),
    },
    "--osrs-scroll-track": {
      name: "track",
      width: 16,
      height: 4,
      scale: 1,
      isInline: true,
      paint: (x) => lit(stone, [0.3, 0.55, 0.65][Math.min(x, 15 - x)] ?? 0.72),
    },
    // The part you grab is the lightest, so it stands out on the track.
    "--osrs-scroll-thumb": {
      name: "thumb",
      width: 16,
      height: 16,
      scale: 2,
      isInline: true,
      paint: tile(
        16,
        16,
        mix(metal, accent, 0.05),
        mix(metal, accent, 0.4),
        false,
      ),
    },
    "--osrs-scroll-up": {
      name: "up",
      width: 16,
      height: 16,
      scale: 3,
      isInline: true,
      paint: arrowPaint(box, accent, "up"),
    },
    "--osrs-scroll-down": {
      name: "down",
      width: 16,
      height: 16,
      scale: 3,
      isInline: true,
      paint: arrowPaint(box, accent, "down"),
    },
    "--osrs-border": css(lit(metal, 1.25)),
    "--osrs-dark-border": css(metal),
    "--osrs-tab": css(lit(stone, 0.8)),
    "--osrs-tab-selected": css(fill),
  };
  return variables;
};
