import { tilt, viewOfBodies, viewOfBounds } from "./camera";
import { findPlayer } from "./head";
import { Budget, MAX_OVERDRAW } from "./limits";
import type { ParsedModel } from "./ply";
import type { Image } from "./png";

export type ModelInstance = {
  model: ParsedModel;
  /**
   * Rotation about the model's vertical axis in radians: a player with PI looks
   * at the camera, with less to the right and with more to the left.
   */
  yaw?: number | undefined;
  /** Horizontal offset in model units, for placing several models in one scene. */
  offsetX?: number | undefined;
  /** Depth offset in model units (positive = closer to the camera). */
  offsetZ?: number | undefined;
};

export type RenderOptions = {
  width: number;
  height: number;
  /**
   * Fraction of the scene's height to keep, measured from the top.
   * 1 renders the full model; ~0.48 gives a chest-up portrait.
   */
  cropTop?: number;
  /**
   * What "the top" means for cropTop. "bounds" (default) uses the bounding
   * box, which held weapons and banners can dominate — a chest-up crop of a
   * player wielding a tall scythe frames mostly scythe. "body" estimates
   * the top of the head itself (hat tips and held items excluded) and
   * frames relative to that; everything above still renders into the
   * canvas and is clipped only by its edge. What isn't a player is shown
   * whole.
   */
  cropRef?: "bounds" | "body";
  /**
   * Body-framed only: fraction of the canvas height reserved above the
   * head for overflow (hat tips, weapons, banners) before the canvas edge
   * clips it. Default 0 — the head sits at the padding line.
   */
  headroomTop?: number;
  /** Fraction of the canvas left empty around the scene (default 0.02). */
  padding?: number;
  /**
   * "contain" (default) scales the scene to fit both axes. "height" fits
   * the vertical crop region only — a tight portrait can then overflow
   * horizontally (shoulders bleeding off a narrow canvas) and is clipped
   * by the canvas edges.
   */
  fit?: "contain" | "height";
  /**
   * Body-framed only: what the canvas centers on horizontally. "body"
   * (default) uses the body's width extent, which a held weapon can skew;
   * "head" pins the head to the canvas center so every portrait points
   * the camera at the same spot.
   */
  centerOn?: "body" | "head";
  /**
   * Where the horizontal center lands, as a fraction of canvas width
   * (default 0.5). A portrait on a full-card-width canvas can anchor the
   * head at 1/6 while weapons overflow across the rest instead of being
   * cut at a narrow canvas edge.
   */
  anchorX?: number;
  /**
   * Render at N x the requested size and box-downsample, to anti-alias
   * edges. Default 2.
   */
  supersample?: number;
  /**
   * Shift every instance so its lowest point sits on a shared baseline,
   * like a lineup standing on the same floor. Default true. Models keep
   * their own origin when false.
   */
  alignBaseline?: boolean;
  /**
   * Fade the bottom of the image over this fraction of the height
   * (e.g. 0.25). Blends cropped models seamlessly into any background
   * without overlay tricks. Default 0 (no fade).
   */
  fadeBottom?: number;
  /**
   * Opacity the bottom fade lands on at the very edge, 0..1. 0 (default)
   * dissolves fully; ~0.5 keeps the model half-visible at the edge for a
   * gentler cut.
   */
  fadeFloor?: number;
};

/** The yaw of our pictures: the other way, what is in a right hand hides the face. */
export const LOOKS_LEFT = 2 * Math.PI - 2.49;

type Instance = { pts: Float32Array; model: ParsedModel };

const DEFAULT_YAW = 3.49;

/** Of two faces that lie on each other, the later one is on top. */
const SAME_DEPTH = 0.01;

/**
 * Renders one or more models into an RGBA buffer (transparent background)
 * using an orthographic projection and a z-buffer - the same unlit look as
 * the site's three.js viewer, with no GPU.
 *
 * Model space is Z-up; the camera looks along +Y after yaw is applied, a
 * little from above.
 */
export function renderScene(
  instances: ModelInstance[],
  options: RenderOptions,
): Uint8ClampedArray {
  const ss = Math.max(1, Math.floor(options.supersample ?? 2));
  const width = options.width * ss;
  const height = options.height * ss;
  const onBodies = options.cropRef === "body";

  // Transform every instance into scene space: rotate about the vertical
  // axis, then map to screen coordinates (x right, y up, z toward camera).
  const transformed = instances.map(({ model, yaw, offsetX, offsetZ }) => {
    const angle = yaw ?? DEFAULT_YAW;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const count = model.positions.length / 3;
    let baseZ = 0;
    if (options.alignBaseline ?? true) {
      baseZ = Infinity;
      for (let i = 0; i < count; i++) {
        const z = model.positions[i * 3 + 2]!;
        if (z < baseZ) baseZ = z;
      }
    }
    const pts = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const mx = model.positions[i * 3]!;
      const my = model.positions[i * 3 + 1]!;
      const mz = model.positions[i * 3 + 2]!;
      pts[i * 3] = -mx * cos - my * sin + (offsetX ?? 0);
      pts[i * 3 + 1] = mz - baseZ;
      pts[i * 3 + 2] = my * cos - mx * sin + (offsetZ ?? 0);
    }
    const body = onBodies ? findPlayer(model, pts, offsetX ?? 0) : undefined;
    tilt(pts);
    model.lifts?.forEach((lift, i) => {
      pts[i * 3 + 2]! += lift;
    });
    return { pts, model, body };
  });

  const bodies = transformed.flatMap(({ body }) => body ?? []);
  const canvas = { width, height };
  const { scale, originX, originY } =
    bodies.length > 0
      ? viewOfBodies(bodies, options, canvas)
      : viewOfBounds(
          transformed.map(({ pts }) => pts),
          onBodies ? { ...options, cropTop: 1, fit: "contain" } : options,
          canvas,
        );

  const rgba = new Uint8ClampedArray(width * height * 4);
  const zbuf = new Float32Array(width * height).fill(-Infinity);
  const pixels = new Budget("large faces", width * height * MAX_OVERDRAW);

  const drawFace = ({ pts, model }: Instance, f: number, alpha: number) => {
    const { colors, indices, textures } = model;
    const ia = indices[f]!;
    const ib = indices[f + 1]!;
    const ic = indices[f + 2]!;

    const ax = originX + pts[ia * 3]! * scale;
    const ay = originY - pts[ia * 3 + 1]! * scale;
    const az = pts[ia * 3 + 2]!;
    const bx = originX + pts[ib * 3]! * scale;
    const by = originY - pts[ib * 3 + 1]! * scale;
    const bz = pts[ib * 3 + 2]!;
    const cx = originX + pts[ic * 3]! * scale;
    const cy = originY - pts[ic * 3 + 1]! * scale;
    const cz = pts[ic * 3 + 2]!;

    const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (!((model.showsBacks ? Math.abs(denom) : -denom) > 1e-9)) return;

    const minPx = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxPx = Math.min(width - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minPy = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const maxPy = Math.min(height - 1, Math.ceil(Math.max(ay, by, cy)));
    if (minPx > maxPx || minPy > maxPy) return;
    pixels.spend((maxPx - minPx + 1) * (maxPy - minPy + 1));
    const texture = textures?.ofFaces[f / 3];

    for (let py = minPy; py <= maxPy; py++) {
      for (let px = minPx; px <= maxPx; px++) {
        const x = px + 0.5;
        const y = py + 0.5;
        const l0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / denom;
        if (l0 < 0) continue;
        const l1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / denom;
        if (l1 < 0) continue;
        const l2 = 1 - l0 - l1;
        if (l2 < 0) continue;

        const z = l0 * az + l1 * bz + l2 * cz;
        const idx = py * width + px;
        if (z < zbuf[idx]! - SAME_DEPTH) continue;
        let red = l0 * colors[ia * 3]!;
        red += l1 * colors[ib * 3]! + l2 * colors[ic * 3]!;
        let green = l0 * colors[ia * 3 + 1]!;
        green += l1 * colors[ib * 3 + 1]! + l2 * colors[ic * 3 + 1]!;
        let blue = l0 * colors[ia * 3 + 2]!;
        blue += l1 * colors[ib * 3 + 2]! + l2 * colors[ic * 3 + 2]!;
        if (texture) {
          const { uvs } = textures!;
          const texel = texelAt(
            texture,
            l0 * uvs[ia * 2]! + l1 * uvs[ib * 2]! + l2 * uvs[ic * 2]!,
            l0 * uvs[ia * 2 + 1]! +
              l1 * uvs[ib * 2 + 1]! +
              l2 * uvs[ic * 2 + 1]!,
          );
          if (texture.rgba[texel + 3] === 0) continue;
          red *= texture.rgba[texel]! / 255;
          green *= texture.rgba[texel + 1]! / 255;
          blue *= texture.rgba[texel + 2]! / 255;
        }
        if (alpha === 1) zbuf[idx] = z;
        const behind = (rgba[idx * 4 + 3]! / 255) * (1 - alpha);
        const sum = alpha + behind;
        rgba[idx * 4] = (red * alpha + rgba[idx * 4]! * behind) / sum;
        rgba[idx * 4 + 1] = (green * alpha + rgba[idx * 4 + 1]! * behind) / sum;
        rgba[idx * 4 + 2] = (blue * alpha + rgba[idx * 4 + 2]! * behind) / sum;
        rgba[idx * 4 + 3] = sum * 255;
      }
    }
  };

  const alphaOf = ({ model }: Instance, f: number) =>
    model.alphas?.[f / 3] ?? 1;
  for (const instance of transformed) {
    for (let f = 0; f < instance.model.indices.length; f += 3) {
      const alpha = alphaOf(instance, f);
      if (alpha === 1) drawFace(instance, f, alpha);
    }
  }
  // Over what is behind them, so after all of that.
  for (const instance of transformed) {
    for (const f of seeThroughFacesOf(instance)) {
      drawFace(instance, f, alphaOf(instance, f));
    }
  }

  const out = ss === 1 ? rgba : downsample(rgba, width, height, ss);

  if (options.fadeBottom && options.fadeBottom > 0) {
    const outHeight = options.height;
    const outWidth = options.width;
    const fadeRows = Math.min(
      outHeight,
      Math.round(outHeight * options.fadeBottom),
    );
    const floor = Math.min(1, Math.max(0, options.fadeFloor ?? 0));
    for (let row = 0; row < fadeRows; row++) {
      const y = outHeight - 1 - row;
      // Smoothstep from the floor alpha at the bottom edge up to full.
      const t = row / fadeRows;
      const factor = floor + (1 - floor) * (t * t * (3 - 2 * t));
      for (let x = 0; x < outWidth; x++) {
        const i = (y * outWidth + x) * 4 + 3;
        out[i] = out[i]! * factor;
      }
    }
  }

  return out;
}

/** From back to front, by their first corner in `indices`. */
function seeThroughFacesOf({ pts, model }: Instance): Uint32Array {
  const { indices, alphas } = model;
  const faces: number[] = [];
  alphas?.forEach((alpha, face) => {
    if (alpha < 1) faces.push(face * 3);
  });
  const depthAt = (corner: number) => pts[indices[corner]! * 3 + 2]!;
  const depthOf = (f: number) => depthAt(f) + depthAt(f + 1) + depthAt(f + 2);
  return Uint32Array.from(faces).sort((a, b) => depthOf(a) - depthOf(b));
}

/**
 * Where in the bytes of a texture, which repeats, this place is. The game leaves
 * out a texel without any alpha, and texture packs use the rest for other things.
 */
function texelAt({ width, height }: Image, u: number, v: number): number {
  const x = Math.floor((u - Math.floor(u)) * width);
  const y = Math.floor((v - Math.floor(v)) * height);
  return (Math.min(y, height - 1) * width + Math.min(x, width - 1)) * 4;
}

/**
 * Box-averages an RGBA buffer down by an integer factor, weighting colour
 * by alpha so transparent samples do not darken edges.
 */
export function downsample(
  src: Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  factor: number,
): Uint8ClampedArray {
  const width = srcWidth / factor;
  const height = srcHeight / factor;
  const out = new Uint8ClampedArray(width * height * 4);
  const samples = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < factor; sy++) {
        for (let sx = 0; sx < factor; sx++) {
          const si = ((y * factor + sy) * srcWidth + x * factor + sx) * 4;
          const alpha = src[si + 3]!;
          // Weight colors by alpha so transparent samples don't darken edges.
          r += src[si]! * alpha;
          g += src[si + 1]! * alpha;
          b += src[si + 2]! * alpha;
          a += alpha;
        }
      }
      const di = (y * width + x) * 4;
      if (a > 0) {
        out[di] = r / a;
        out[di + 1] = g / a;
        out[di + 2] = b / a;
        out[di + 3] = a / samples;
      }
    }
  }
  return out;
}
