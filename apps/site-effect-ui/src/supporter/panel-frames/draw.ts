import type { PanelTheme } from "@runeprofile/runescape";

import { Dice } from "../dice.ts";
import { OUTSET, Relief } from "./relief.ts";
import { PANEL_FRAMES } from "./themes.ts";

/** Drawn at three times its size, so it's sharp on every screen. */
const SCALE = 3;
const PIXEL = 1.5;

const hash = (text: string) =>
  Array.from(text).reduce(
    (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619),
    2166136261,
  );

/**
 * Draws a frame for a panel of exactly this size. The canvas reaches
 * `OUTSET` pixels past the panel, see .osrs-panel-frame. The same `seed` gives
 * the same frame.
 */
export function drawPanelFrame(
  canvas: HTMLCanvasElement,
  theme: PanelTheme,
  { width, height, seed }: { width: number; height: number; seed: string },
) {
  const w = Math.round(width / PIXEL) + OUTSET * 2;
  const h = Math.round(height / PIXEL) + OUTSET * 2;
  const relief = new Relief(w, h, new Dice(hash(theme + seed)));
  PANEL_FRAMES[theme](relief);

  const small = new OffscreenCanvas(w, h);
  small
    .getContext("2d")
    ?.putImageData(new ImageData(relief.render(), w, h), 0, 0);
  // Shown as is. Turning it into an image first takes longer than drawing it.
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, canvas.width, canvas.height);
}
