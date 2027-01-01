import { Budget, MAX_CELLS, MAX_OVERDRAW } from "./limits";
import type { RenderOptions } from "./rasterizer";

export type Body = {
  /**
   * Framing top: the player's own head, with hat tips and held gear
   * excluded. The same height above the ground for everyone who stands, so
   * every head lands in the same spot. Tall headgear reaches past it and
   * overflows — see {@link RenderOptions.headroomTop}.
   */
  top: number;
  /** Horizontal extent of the trunk, held items excluded. */
  left: number;
  right: number;
  /** Center of the head, and how close it is to the camera. */
  headCenterX: number;
  headDepth: number;
};

type Run = { width: number; midX: number };

/** Silhouette resolution. Finer than a limb, coarser than modelling noise. */
const CELL = 4;
/**
 * Anything whose horizontal run is thinner than this is not part of a
 * player: sword blades, scythe shafts, banner poles, bow limbs, the tip of
 * a wizard hat. A neck is about 16 units and an arm about 20, so this
 * keeps every real body part.
 */
const MIN_LIMB = 12;
/**
 * Framing height above the feet — where the top of a plain head sits.
 * Every player model is exported from the same skeleton in the same idle
 * stance, so this is a fixed distance rather than a proportion of a
 * particular model: gear changes a silhouette enormously (a scythe
 * doubles the height, a banner doubles it again) but it cannot move the
 * shoulders. Measured across real profiles: bare heads top out at
 * 192-208 and hooded ones reach 230, so framing here puts every head in
 * the same place and lets tall headgear overflow.
 */
export const HEAD_TOP = 202;
/** A head below this is that of someone who bends over. */
const LOWEST_STANDING_HEAD = 190;
const HEAD_SIZE = 32;
/** Band the head is looked for in, from its top. */
const HEAD_BAND_LOW = -40;
const HEAD_BAND_HIGH = 13;
/** What can be between the body and a head on a thin neck, or in a visor. */
const MAX_NECK = 20;
/** How far to the side of their own tile a head can be. */
const MAX_LEAN = 64;
/** Band used for trunk width, above the feet. */
const TRUNK_LOW = 80;
const TRUNK_HIGH = 140;
/** What is lower isn't someone who stands, or there is nothing like a body. */
const MIN_STANDING_HEIGHT = 150;
/** Who sits or kneels, and no pet or thing. */
const MIN_SITTING_HEIGHT = 100;
/** Anything wider on top is a back. */
const MAX_HEAD_WIDTH = 56;

const medianOf = (numbers: number[]): number | undefined =>
  numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)];

/**
 * Finds the body of someone who stands, ignoring anything held that
 * sticks out: weapon blades, banner poles, hat tips. Nothing for who sits or
 * swims, and for what isn't a player.
 *
 * Measured straight on: the camera tilts after this.
 *
 * Two ideas do the work.
 *
 * The first is to measure silhouette *area* rather than vertex counts.
 * Density is a decoy — tessellation follows how a garment was modelled,
 * so a detailed hood or a texture-split cape outvotes the big flat quads
 * of a torso, and a model's own bounding box is no better because a held
 * scythe or banner owns most of it.
 *
 * The second is that a player is the thick, connected part of that
 * silhouette. Gear attaches through something thin — a shaft, a pole, a
 * string — so thinning the silhouette by {@link MIN_LIMB} severs held
 * items from the body, and the largest surviving component is the player.
 * Width alone cannot tell them apart: a hood or a hat brim is as wide as
 * the trunk it sits on, which is why "the neck is the narrow part" fails
 * on exactly the models it needs to handle.
 *
 * With the body isolated, its feet give a ground plane that gear dangling
 * below cannot shift, and the framing height above that plane is fixed —
 * so every player is framed identically instead of being zoomed by
 * whatever they happen to be wearing. Only a head that is clearly lower, of
 * someone who mines or fishes, takes the frame down with it.
 */
export function findBody(
  pts: Float32Array,
  indices: Uint32Array,
  /** The x of the player's own tile */
  standsAt: number,
  /** Also of who sits or kneels, if their head is clearly on top */
  alsoSitting = false,
): Body | undefined {
  const count = pts.length / 3;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = pts[i * 3]!;
    const y = pts[i * 3 + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  if (!(maxY > minY) || !(maxX > minX)) return undefined;

  const cols = Math.ceil((maxX - minX) / CELL) + 1;
  const rows = Math.ceil((maxY - minY) / CELL) + 1;
  if (cols * rows > MAX_CELLS) return undefined;
  const grid = new Uint8Array(cols * rows);
  const cells = new Budget("wide faces", MAX_CELLS * MAX_OVERDRAW);
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t]!;
    const ib = indices[t + 1]!;
    const ic = indices[t + 2]!;
    const ax = (pts[ia * 3]! - minX) / CELL;
    const ay = (pts[ia * 3 + 1]! - minY) / CELL;
    const bx = (pts[ib * 3]! - minX) / CELL;
    const by = (pts[ib * 3 + 1]! - minY) / CELL;
    const cx = (pts[ic * 3]! - minX) / CELL;
    const cy = (pts[ic * 3 + 1]! - minY) / CELL;
    const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(denom) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(cols - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(rows - 1, Math.ceil(Math.max(ay, by, cy)));
    cells.spend(Math.max(0, x1 - x0 + 1) * Math.max(0, y1 - y0 + 1));
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) {
        const x = px + 0.5;
        const y = py + 0.5;
        const l0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / denom;
        if (l0 < 0) continue;
        const l1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / denom;
        if (l1 < 0) continue;
        if (1 - l0 - l1 < 0) continue;
        grid[py * cols + px] = 1;
      }
    }
  }

  // Thin the silhouette: clear every horizontal run narrower than a limb,
  // which severs held gear from the body it is attached to.
  const minRun = Math.max(1, Math.round(MIN_LIMB / CELL));
  const thick = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    let run = 0;
    for (let c = 0; c <= cols; c++) {
      const filled = c < cols && grid[r * cols + c] === 1;
      if (filled) {
        run++;
        continue;
      }
      if (run >= minRun) {
        for (let k = c - run; k < c; k++) thick[r * cols + k] = 1;
      }
      run = 0;
    }
  }

  // Largest connected component of what survived: the player.
  const label = new Int32Array(cols * rows).fill(-1);
  const stack: number[] = [];
  let bestLabel = -1;
  let bestArea = 0;
  let nextLabel = 0;
  for (let start = 0; start < cols * rows; start++) {
    if (thick[start] !== 1 || label[start] !== -1) continue;
    const id = nextLabel++;
    let area = 0;
    stack.push(start);
    label[start] = id;
    while (stack.length > 0) {
      const cell = stack.pop()!;
      area++;
      const cr = (cell / cols) | 0;
      const cc = cell % cols;
      const push = (nr: number, nc: number) => {
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) return;
        const n = nr * cols + nc;
        if (thick[n] !== 1 || label[n] !== -1) return;
        label[n] = id;
        stack.push(n);
      };
      push(cr - 1, cc);
      push(cr + 1, cc);
      push(cr, cc - 1);
      push(cr, cc + 1);
    }
    if (area > bestArea) {
      bestArea = area;
      bestLabel = id;
    }
  }
  if (bestLabel < 0) return undefined;

  const runsIn = (row: number, isIn: (cell: number) => boolean): Run[] => {
    const runs: Run[] = [];
    let start = -1;
    for (let c = 0; c <= cols; c++) {
      const filled = c < cols && isIn(row * cols + c);
      if (filled && start < 0) start = c;
      if (filled || start < 0) continue;
      const width = (c - start) * CELL;
      runs.push({ width, midX: minX + start * CELL + width / 2 });
      start = -1;
    }
    return runs;
  };
  const bodyRun = (row: number): Run =>
    runsIn(row, (cell) => label[cell] === bestLabel).reduce(
      (widest, run) => (run.width > widest.width ? run : widest),
      { width: 0, midX: 0 },
    );

  // The ground plane is the bottom of the model, not the bottom of the
  // body component: thinning removes the legs, which are the narrowest
  // part of a standing player. The plugin exports a character standing on
  // the ground, and gear hangs from the body rather than below the feet —
  // checked against real profiles including a planted banner pole and a
  // grounded bow, whose lowest points sit level with the boots.
  let bodyTopRow = -1;
  for (let r = rows - 1; r >= 0; r--) {
    if (bodyRun(r).width > 0) {
      bodyTopRow = r;
      break;
    }
  }
  const bodyHeight = bodyTopRow < 0 ? 0 : bodyTopRow * CELL;
  const stands = bodyHeight >= MIN_STANDING_HEIGHT;
  if (!stands && !(alsoSitting && bodyHeight >= MIN_SITTING_HEIGHT)) {
    return undefined;
  }

  const rowAt = (heightAboveFeet: number) =>
    Math.min(rows - 1, Math.max(0, Math.round(heightAboveFeet / CELL)));

  /** The run closest to where the player stands, if it can be their head. */
  const headRun = (row: number): Run | undefined =>
    runsIn(row, (cell) => thick[cell] === 1)
      .filter(({ midX }) => Math.abs(midX - standsAt) <= MAX_LEAN)
      .sort((a, b) => Math.abs(a.midX - standsAt) - Math.abs(b.midX - standsAt))
      .at(0);

  const topRuns = Array.from({ length: HEAD_SIZE / CELL }, (_, i) =>
    headRun(bodyTopRow - i),
  );
  const isHeadOnTop = topRuns.every(
    (run) => run && run.width <= MAX_HEAD_WIDTH,
  );
  if (!stands && !isHeadOnTop) return undefined;

  let headRow = stands ? rowAt(TRUNK_HIGH) : bodyTopRow;
  for (let r = headRow; r < rows && r - headRow <= MAX_NECK / CELL; r++) {
    if (headRun(r)) headRow = r;
  }
  const highest = (headRow + 1) * CELL;
  const headTop = highest < LOWEST_STANDING_HEAD ? highest : HEAD_TOP;

  // Head center: the median run center across the head band. Median rather
  // than mean so a brim, or a row where a weapon merges into the head's
  // run, cannot drag the camera sideways.
  const headMids: number[] = [];
  for (
    let r = rowAt(headTop + HEAD_BAND_LOW);
    r <= rowAt(headTop + HEAD_BAND_HIGH);
    r++
  ) {
    const run = headRun(r);
    if (run) headMids.push(run.midX);
  }
  const headCenterX = medianOf(headMids) ?? (minX + maxX) / 2;

  // Trunk extent, for callers that center on the body instead of the head.
  let left = Infinity;
  let right = -Infinity;
  for (let r = rowAt(TRUNK_LOW); r <= rowAt(TRUNK_HIGH); r++) {
    const { width, midX } = bodyRun(r);
    if (width <= 0) continue;
    if (midX - width / 2 < left) left = midX - width / 2;
    if (midX + width / 2 > right) right = midX + width / 2;
  }
  if (left > right) {
    left = minX;
    right = maxX;
  }

  const top = minY + headTop;
  const depths: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const isNearHead =
      Math.abs(pts[i]! - headCenterX) < HEAD_SIZE / 2 &&
      Math.abs(pts[i + 1]! - (top - HEAD_SIZE / 2)) < HEAD_SIZE / 2;
    if (isNearHead) depths.push(pts[i + 2]!);
  }
  const headDepth = medianOf(depths) ?? 0;

  return { top, left, right, headCenterX, headDepth };
}
