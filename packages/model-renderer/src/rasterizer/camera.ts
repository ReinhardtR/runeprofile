import { type Body, HEAD_TOP } from "./body";
import type { RenderOptions } from "./rasterizer";

/** How far from above the camera looks. */
const ANGLE = (8 * Math.PI) / 180;
const COS = Math.cos(ANGLE);
const SIN = Math.sin(ANGLE);

/** How far the crown, which is highest from above, is behind the face. */
const CROWN_DEPTH = 9;

const tiltedY = (y: number, z: number) => y * COS - z * SIN;

/** From straight on, where bodies are measured, to what the camera sees. */
export function tilt(pts: Float32Array): void {
  for (let i = 0; i < pts.length; i += 3) {
    const y = pts[i + 1]!;
    const z = pts[i + 2]!;
    pts[i + 1] = tiltedY(y, z);
    pts[i + 2] = z * COS + y * SIN;
  }
}

export type View = {
  /** Pixels per model unit */
  scale: number;
  /** The pixel of x = 0 and y = 0. Pixels go down, y goes up. */
  originX: number;
  originY: number;
};

type Size = { width: number; height: number };

/**
 * Frames on the bodies alone: held items and pets don't affect scale, position
 * or centering. They overflow and get clipped by the canvas, so every player's
 * head lands at the same spot at the same size.
 */
export function viewOfBodies(
  bodies: Body[],
  options: RenderOptions,
  { width, height }: Size,
): View {
  const { padding = 0.02, cropTop = 1, headroomTop = 0 } = options;
  const tops = bodies.map(({ top, headDepth }) =>
    tiltedY(top, headDepth - CROWN_DEPTH),
  );
  const top = Math.max(...tops);
  const left = Math.min(...bodies.map((body) => body.left));
  const right = Math.max(...bodies.map((body) => body.right));
  const headX =
    bodies.reduce((sum, { headCenterX }) => sum + headCenterX, 0) /
    bodies.length;

  const padTop = Math.max(padding, headroomTop);
  const shown = top - Math.min(...tops) + HEAD_TOP * cropTop;
  const byHeight = (height * (1 - padTop - padding)) / shown;
  const byWidth = (width * (1 - padding * 2)) / (right - left);
  const scale =
    options.fit === "height" ? byHeight : Math.min(byHeight, byWidth);
  const centerX = options.centerOn === "head" ? headX : (left + right) / 2;
  return {
    scale,
    originX: width * (options.anchorX ?? 0.5) - centerX * scale,
    originY: height * padTop + top * scale,
  };
}

/** Frames on everything there is, standing on the bottom of the canvas. */
export function viewOfBounds(
  models: Float32Array[],
  options: RenderOptions,
  { width, height }: Size,
): View {
  const { padding = 0.02, cropTop = 1, anchorX = 0.5 } = options;
  let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const pts of models) {
    for (let i = 0; i < pts.length; i += 3) {
      minX = Math.min(minX, pts[i]!);
      maxX = Math.max(maxX, pts[i]!);
      minY = Math.min(minY, pts[i + 1]!);
      maxY = Math.max(maxY, pts[i + 1]!);
    }
  }

  const bottom = maxY - (maxY - minY) * cropTop;
  const room = 2 * Math.min(anchorX, 1 - anchorX) * width;
  const byHeight = (height * (1 - padding * 2)) / (maxY - bottom || 1);
  const byWidth = (room * (1 - padding * 2)) / (maxX - minX || 1);
  const scale =
    options.fit === "height" ? byHeight : Math.min(byHeight, byWidth);
  return {
    scale,
    originX: width * anchorX - ((minX + maxX) / 2) * scale,
    originY: height * (1 - padding) + bottom * scale,
  };
}
