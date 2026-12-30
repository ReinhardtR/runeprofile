// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.
import { type Texture, limitLight, shade } from "./colors.ts";
import { at, divide } from "./ints.ts";
import { type Model, NO_TEXTURE, type Triangles } from "./model.ts";
import {
  type Brush,
  CENTER,
  type Corner,
  type Point,
  WIDTH,
  ZOOM,
  fillFlat,
  fillSmooth,
  fillTexture,
} from "./triangles.ts";

const FULL_CIRCLE = 2048;
const wave = (of: (angle: number) => number) =>
  Int32Array.from({ length: FULL_CIRCLE }, (_, i) =>
    Math.trunc(65536 * of(i * (Math.PI / 1024))),
  );
export const SINE = wave(Math.sin);
export const COSINE = wave(Math.cos);

const LIGHT = { x: -50, y: -10, z: -50 };
const LIGHT_LENGTH = Math.trunc(Math.hypot(LIGHT.x, LIGHT.y, LIGHT.z));

const SMOOTH = 0;
const FLAT = 1;
const BLACK = 3;
const HIDDEN = 2;

/** Which way every face looks, and every vertex between its smooth faces. */
const findNormals = ({ vertices, faceCount, corners, kinds }: Model) => {
  const { x, y, z } = vertices;
  const faces = new Int32Array(faceCount * 3);
  const sums = new Int32Array(x.length * 4);
  for (let i = 0; i < faceCount; i++) {
    const a = at(corners.a, i);
    const b = at(corners.b, i);
    const c = at(corners.c, i);
    const bx = at(x, b) - at(x, a);
    const by = at(y, b) - at(y, a);
    const bz = at(z, b) - at(z, a);
    const cx = at(x, c) - at(x, a);
    const cy = at(y, c) - at(y, a);
    const cz = at(z, c) - at(z, a);
    let nx = (by * cz - cy * bz) | 0;
    let ny = (bz * cx - cz * bx) | 0;
    let nz = (bx * cy - cx * by) | 0;
    while (Math.max(nx, ny, nz) > 8192 || Math.min(nx, ny, nz) < -8192) {
      nx >>= 1;
      ny >>= 1;
      nz >>= 1;
    }
    const length = Math.trunc(Math.sqrt(nx * nx + ny * ny + nz * nz)) || 1;
    nx = divide(nx * 256, length);
    ny = divide(ny * 256, length);
    nz = divide(nz * 256, length);
    faces.set([nx, ny, nz], i * 3);
    if (at(kinds, i) !== SMOOTH) continue;
    for (const vertex of [a, b, c]) {
      sums[vertex * 4] = at(sums, vertex * 4) + nx;
      sums[vertex * 4 + 1] = at(sums, vertex * 4 + 1) + ny;
      sums[vertex * 4 + 2] = at(sums, vertex * 4 + 2) + nz;
      sums[vertex * 4 + 3] = at(sums, vertex * 4 + 3) + 1;
    }
  }
  return { faces, sums };
};

export interface Lamp {
  readonly ambient: number;
  readonly contrast: number;
}

const lightModel = (model: Model, { ambient, contrast }: Lamp) => {
  const { faces, sums } = findNormals(model);
  const strength = (LIGHT_LENGTH * contrast) >> 8;
  const towardsLight = (normals: Int32Array, i: number) =>
    LIGHT.y * at(normals, i + 1) +
    LIGHT.z * at(normals, i + 2) +
    LIGHT.x * at(normals, i);
  return {
    ofFace: (face: number) =>
      divide(towardsLight(faces, face * 3), divide(strength, 2) + strength) +
      ambient,
    ofVertex: (vertex: number) =>
      divide(
        towardsLight(sums, vertex * 4),
        strength * at(sums, vertex * 4 + 3),
      ) + ambient,
  };
};

export interface Pose {
  readonly xAngle: number;
  readonly yAngle: number;
  readonly zAngle: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Turns and moves the model, and finds where its vertices are in the icon. */
const place = ({ x: xs, y: ys, z: zs }: Model["vertices"], pose: Pose) => {
  const sinX = at(SINE, pose.xAngle);
  const cosX = at(COSINE, pose.xAngle);
  const sinY = at(SINE, pose.yAngle);
  const cosY = at(COSINE, pose.yAngle);
  const sinZ = at(SINE, pose.zAngle);
  const cosZ = at(COSINE, pose.zAngle);
  const middle = (sinX * pose.y + cosX * pose.z) >> 16;

  const count = xs.length;
  const local = {
    x: new Int32Array(count),
    y: new Int32Array(count),
    z: new Int32Array(count),
  };
  const columns = new Int32Array(count);
  const rows = new Int32Array(count);
  const depths = new Int32Array(count);
  for (let i = 0; i < count; i++) {
    let x = at(xs, i);
    let y = at(ys, i);
    let z = at(zs, i);
    if (pose.zAngle !== 0)
      [x, y] = [(y * sinZ + x * cosZ) >> 16, (y * cosZ - x * sinZ) >> 16];
    if (pose.yAngle !== 0)
      [x, z] = [(z * sinY + x * cosY) >> 16, (z * cosY - x * sinY) >> 16];
    x += pose.x;
    y += pose.y;
    z += pose.z;
    [y, z] = [(y * cosX - z * sinX) >> 16, (y * sinX + z * cosX) >> 16];
    local.x[i] = x;
    local.y[i] = y;
    local.z[i] = z;
    columns[i] = divide(x * ZOOM, z) + CENTER;
    rows[i] = divide(y * ZOOM, z) + CENTER;
    depths[i] = z - middle;
  }
  return { local, columns, rows, depths };
};

const lengthOf = (a: number, b: number) =>
  Math.trunc(Math.sqrt((a * a + b * b) | 0) + 0.99);

const measure = ({ x, y, z }: Model["vertices"]) => {
  let height = 0;
  let bottom = 0;
  let squaredWidth = 0;
  for (let i = 0; i < x.length; i++) {
    height = Math.max(height, -at(y, i));
    bottom = Math.max(bottom, at(y, i));
    squaredWidth = Math.max(squaredWidth, (at(x, i) ** 2 + at(z, i) ** 2) | 0);
  }
  const width = Math.trunc(Math.sqrt(squaredWidth) + 0.99);
  const radius = lengthOf(width, height);
  return { height, radius, diameter: radius + lengthOf(width, bottom) };
};

export const heightOf = (model: Model): number =>
  measure(model.vertices).height;

interface Placed {
  readonly face: number;
  readonly depth: number;
}

const averageDepth = (...groups: ReadonlyArray<ReadonlyArray<Placed>>) => {
  const faces = groups.flat();
  return faces.length === 0
    ? 0
    : divide(
        faces.reduce((total, { depth }) => total + depth, 0),
        faces.length,
      );
};

/**
 * The order to draw faces in, given from far to near. Priorities 10 and 11 go
 * in between the others, as far as they are behind the average of those.
 */
const sortByPriority = (
  faces: ReadonlyArray<Placed>,
  priorities: Int8Array,
): ReadonlyArray<Placed> => {
  const groups = Array.from({ length: 12 }, (): Array<Placed> => []);
  for (const placed of faces) {
    const priority = at(priorities, placed.face);
    const group = groups[priority];
    if (!group) throw new RangeError(`A face has priority ${priority}`);
    group.push(placed);
  }
  const of = (priority: number) => groups[priority] ?? [];

  const floating = [...of(10), ...of(11)];
  const behind = new Map([
    [0, averageDepth(of(1), of(2))],
    [3, averageDepth(of(3), of(4))],
    [5, averageDepth(of(6), of(8))],
  ]);
  const ordered: Array<Placed> = [];
  let used = 0;
  for (let priority = 0; priority < 10; priority++) {
    const limit = behind.get(priority);
    for (
      let next = floating[used];
      limit !== undefined && next && next.depth > limit;
      next = floating[++used]
    )
      ordered.push(next);
    ordered.push(...of(priority));
  }
  return [...ordered, ...floating.slice(used)];
};

const FURTHEST = 6000;

export const drawModel = (
  model: Model,
  lamp: Lamp,
  pose: Pose,
  paint: Pick<Brush, "pixels" | "palette"> & {
    readonly textures: ReadonlyMap<number, Texture>;
  },
): void => {
  const { corners, anchors, kinds, transparencies, colors, textures } = model;
  const { radius, diameter } = measure(model.vertices);
  if (diameter >= FURTHEST) return;
  const { local, columns, rows, depths } = place(model.vertices, pose);
  const light = lightModel(model, lamp);

  const kindOf = (face: number) => {
    const transparency = at(transparencies, face);
    if (transparency === -1) return HIDDEN;
    const kind = transparency === -2 ? BLACK : at(kinds, face);
    if (kind === SMOOTH || kind === FLAT) return kind;
    return kind === BLACK && at(textures, face) === NO_TEXTURE ? BLACK : HIDDEN;
  };

  const byDepth = new Map<number, Array<Placed>>();
  for (let face = 0; face < model.faceCount; face++) {
    if (kindOf(face) === HIDDEN) continue;
    const a = at(corners.a, face);
    const b = at(corners.b, face);
    const c = at(corners.c, face);
    const isFacingUs =
      ((at(columns, a) - at(columns, b)) * (at(rows, c) - at(rows, b)) -
        (at(columns, c) - at(columns, b)) * (at(rows, a) - at(rows, b))) |
      0;
    if (isFacingUs <= 0) continue;
    const depth =
      divide(at(depths, a) + at(depths, b) + at(depths, c), 3) + radius;
    if (depth < 0) throw new RangeError(`A face lies at ${depth}`);
    if (depth >= diameter) continue;
    const others = byDepth.get(depth);
    if (others) others.push({ face, depth });
    else byDepth.set(depth, [{ face, depth }]);
  }
  const farToNear = [...byDepth]
    .sort(([a], [b]) => b - a)
    .flatMap(([, faces]) => faces);

  const pointsOf = ({ a, b, c }: Triangles, face: number) => {
    const point = (vertex: number): Point => ({
      x: at(local.x, vertex),
      y: at(local.y, vertex),
      z: at(local.z, vertex),
    });
    return [
      point(at(a, face)),
      point(at(b, face)),
      point(at(c, face)),
    ] as const;
  };

  const drawFace = (face: number) => {
    const kind = kindOf(face);
    const color = at(colors, face);
    const textureId = at(textures, face);
    const isTextured = textureId !== NO_TEXTURE;
    const paletteIndex = (amount: number) =>
      isTextured ? limitLight(amount) : shade(color, amount);
    const faceLight = kind === FLAT ? paletteIndex(light.ofFace(face)) : 128;
    const corner = (vertex: number): Corner => ({
      x: at(columns, vertex),
      y: at(rows, vertex),
      light: kind === SMOOTH ? paletteIndex(light.ofVertex(vertex)) : faceLight,
    });
    const a = corner(at(corners.a, face));
    const b = corner(at(corners.b, face));
    const c = corner(at(corners.c, face));
    const brush = {
      pixels: paint.pixels,
      palette: paint.palette,
      transparency: at(transparencies, face) & 255,
      isClipped: Math.min(a.x, b.x, c.x) < 0 || Math.max(a.x, b.x, c.x) > WIDTH,
    };
    if (isTextured) {
      const texture = paint.textures.get(textureId);
      if (!texture) throw new RangeError(`No texture ${textureId}`);
      fillTexture(brush, a, b, c, pointsOf(anchors, face), texture);
    } else if (kind === SMOOTH) fillSmooth(brush, a, b, c);
    else fillFlat(brush, a, b, c, at(paint.palette, faceLight));
  };

  const ordered = model.priorities
    ? sortByPriority(farToNear, model.priorities)
    : farToNear;
  for (const { face } of ordered) drawFace(face);
};
