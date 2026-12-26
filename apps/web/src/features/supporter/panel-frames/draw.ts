import { PanelTheme } from "@runeprofile/runescape";

import { Dice, OUTSET, REACH, Relief } from "./relief";
import { PANEL_FRAMES } from "./themes";

/** Drawn at three times its size, so it's sharp on every screen. */
const SCALE = 3;
const PIXEL = 1.5;

const hash = (text: string) =>
  [...text].reduce(
    (h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619),
    2166136261,
  );

/**
 * Draws a frame for a panel of exactly this size, and returns the image and the
 * border-image that goes with it. The same `seed` gives the same frame.
 */
export async function drawPanelFrame(
  theme: PanelTheme,
  { width, height, seed }: { width: number; height: number; seed: string },
) {
  const w = Math.round(width / PIXEL) + OUTSET * 2;
  const h = Math.round(height / PIXEL) + OUTSET * 2;
  const relief = new Relief(w, h, new Dice(hash(theme + seed)));
  PANEL_FRAMES[theme](relief);

  const small = new OffscreenCanvas(w, h);
  small
    .getContext("2d")!
    .putImageData(new ImageData(relief.render(), w, h), 0, 0);
  const large = new OffscreenCanvas(w * SCALE, h * SCALE);
  const ctx = large.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, large.width, large.height);

  const url = URL.createObjectURL(await large.convertToBlob());
  const slice = Math.min(REACH, Math.floor(Math.min(w, h) / 2) - 1);
  return {
    url,
    borderImage: `url("${url}") ${slice * SCALE} / ${slice * PIXEL}px / ${OUTSET * PIXEL}px stretch`,
  };
}
