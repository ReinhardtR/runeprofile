// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.
import { Reader } from "@abextm/cache2";

import { at } from "./ints.ts";

export interface Triangles {
  readonly a: Int32Array;
  readonly b: Int32Array;
  readonly c: Int32Array;
}

export interface Model {
  readonly vertices: {
    readonly x: Int32Array;
    readonly y: Int32Array;
    readonly z: Int32Array;
  };
  readonly faceCount: number;
  readonly corners: Triangles;
  /** The three vertices that say how a face's texture lies. */
  readonly anchors: Triangles;
  readonly kinds: Int8Array;
  readonly transparencies: Int8Array;
  /** Without them only distance decides which face is drawn first. */
  readonly priorities: Int8Array | undefined;
  readonly colors: Uint16Array;
  readonly textures: Uint16Array;
}

export const NO_TEXTURE = 0xffff;
const PER_FACE = 255;

/** The parts of a model lie behind each other. Every call gives the next. */
const splitParts = (bytes: Uint8Array) => {
  let offset = 0;
  return (length: number) => {
    const part = new Reader(bytes.subarray(offset));
    offset += length;
    return part;
  };
};

const readDelta = (from: Reader) =>
  from.view.getUint8(from.offset) < 128 ? from.u8() - 64 : from.u16() - 0xc000;

const readVertices = (
  count: number,
  flags: Reader,
  xs: Reader,
  ys: Reader,
  zs: Reader,
): Model["vertices"] => {
  const vertices = {
    x: new Int32Array(count),
    y: new Int32Array(count),
    z: new Int32Array(count),
  };
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < count; i++) {
    const moved = flags.u8();
    if (moved & 1) x += readDelta(xs);
    if (moved & 2) y += readDelta(ys);
    if (moved & 4) z += readDelta(zs);
    vertices.x[i] = x;
    vertices.y[i] = y;
    vertices.z[i] = z;
  }
  return vertices;
};

const emptyTriangles = (count: number): Triangles => ({
  a: new Int32Array(count),
  b: new Int32Array(count),
  c: new Int32Array(count),
});

const copyTriangles = ({ a, b, c }: Triangles): Triangles => ({
  a: a.slice(),
  b: b.slice(),
  c: c.slice(),
});

/** Most faces share two vertices with the one before. */
const readCorners = (count: number, types: Reader, deltas: Reader) => {
  const corners = emptyTriangles(count);
  let a = 0;
  let b = 0;
  let c = 0;
  for (let i = 0; i < count; i++) {
    const type = types.u8();
    if (type < 1 || type > 4) continue;
    if (type === 1) {
      a = readDelta(deltas) + c;
      b = readDelta(deltas) + a;
      c = readDelta(deltas) + b;
    } else {
      if (type === 2) b = c;
      if (type === 3) a = c;
      if (type === 4) [a, b] = [b, a];
      c += readDelta(deltas);
    }
    corners.a[i] = a;
    corners.b[i] = b;
    corners.c[i] = c;
  }
  return corners;
};

const readTriangles = (count: number, isUsed: (i: number) => boolean) => {
  const triangles = emptyTriangles(count);
  return (from: Reader) => {
    for (let i = 0; i < count; i++) {
      if (!isUsed(i)) continue;
      triangles.a[i] = from.u16();
      triangles.b[i] = from.u16();
      triangles.c[i] = from.u16();
    }
    return triangles;
  };
};

const copyTriangle = (
  to: Triangles,
  i: number,
  from: Triangles,
  index: number,
) => {
  to.a[i] = at(from.a, index);
  to.b[i] = at(from.b, index);
  to.c[i] = at(from.c, index);
};

/** Models whose textures are listed per face. */
const readTexturedModel = (bytes: Uint8Array, hasBones: boolean): Model => {
  const footer = new Reader(
    bytes.subarray(bytes.length - (hasBones ? 26 : 23)),
  );
  const vertexCount = footer.u16();
  const faceCount = footer.u16();
  const anchorCount = footer.u8();
  const hasKinds = footer.u8() === 1;
  const priority = footer.u8();
  const hasTransparencies = footer.u8() === 1;
  const hasFaceGroups = footer.u8() === 1;
  const hasTextures = footer.u8() === 1;
  const hasVertexGroups = footer.u8() === 1;
  if (hasBones) footer.u8();
  const xLength = footer.u16();
  const yLength = footer.u16();
  const zLength = footer.u16();
  const cornersLength = footer.u16();
  const anchorIndexesLength = footer.u16();
  const vertexGroupsLength = hasBones
    ? footer.u16()
    : hasVertexGroups
      ? vertexCount
      : 0;

  const next = splitParts(bytes);
  const anchorKinds = next(anchorCount).array(anchorCount);
  const isPlain = (anchor: number) => at(anchorKinds, anchor) === 0;
  const moves = next(vertexCount);
  const kindsPart = next(hasKinds ? faceCount : 0);
  const cornerTypes = next(faceCount);
  const prioritiesPart = next(priority === PER_FACE ? faceCount : 0);
  next(hasFaceGroups ? faceCount : 0);
  next(vertexGroupsLength);
  const transparenciesPart = next(hasTransparencies ? faceCount : 0);
  const cornerDeltas = next(cornersLength);
  const texturesPart = next(hasTextures ? faceCount * 2 : 0);
  const anchorIndexes = next(anchorIndexesLength);
  const colorsPart = next(faceCount * 2);
  const vertices = readVertices(
    vertexCount,
    moves,
    next(xLength),
    next(yLength),
    next(zLength),
  );
  const anchorTriangles = readTriangles(anchorCount, isPlain)(next(0));

  const corners = readCorners(faceCount, cornerTypes, cornerDeltas);
  const anchors = copyTriangles(corners);
  const kinds = new Int8Array(faceCount);
  const transparencies = new Int8Array(faceCount);
  const priorities =
    priority === PER_FACE ? new Int8Array(faceCount) : undefined;
  const colors = new Uint16Array(faceCount);
  const textures = new Uint16Array(faceCount).fill(NO_TEXTURE);
  for (let i = 0; i < faceCount; i++) {
    colors[i] = colorsPart.u16();
    if (hasKinds) kinds[i] = kindsPart.i8();
    if (priorities) priorities[i] = prioritiesPart.i8();
    if (hasTransparencies) transparencies[i] = transparenciesPart.i8();
    if (!hasTextures) continue;
    const texture = texturesPart.u16();
    if (texture === 0) continue;
    textures[i] = texture - 1;
    if (anchorCount === 0) continue;
    const anchor = anchorIndexes.u8();
    if (anchor > 0 && isPlain(anchor - 1))
      copyTriangle(anchors, i, anchorTriangles, anchor - 1);
  }

  return {
    vertices,
    faceCount,
    corners,
    anchors,
    kinds,
    transparencies,
    priorities,
    colors,
    textures,
  };
};

const FLAT_FLAG = 1;
const TEXTURE_FLAG = 2;

/** Older models, that keep a face's texture where its color would be. */
const readPlainModel = (bytes: Uint8Array, hasBones: boolean): Model => {
  const footer = new Reader(
    bytes.subarray(bytes.length - (hasBones ? 23 : 18)),
  );
  const vertexCount = footer.u16();
  const faceCount = footer.u16();
  const anchorCount = footer.u8();
  const hasFlags = footer.u8() === 1;
  const priority = footer.u8();
  const hasTransparencies = footer.u8() === 1;
  const hasFaceGroups = footer.u8() === 1;
  const hasVertexGroups = footer.u8() === 1;
  if (hasBones) footer.u8();
  const xLength = footer.u16();
  const yLength = footer.u16();
  const zLength = footer.u16();
  const cornersLength = footer.u16();
  const vertexGroupsLength = hasBones
    ? footer.u16()
    : hasVertexGroups
      ? vertexCount
      : 0;

  const next = splitParts(bytes);
  const moves = next(vertexCount);
  const cornerTypes = next(faceCount);
  const prioritiesPart = next(priority === PER_FACE ? faceCount : 0);
  next(hasFaceGroups ? faceCount : 0);
  const flagsPart = next(hasFlags ? faceCount : 0);
  next(vertexGroupsLength);
  const transparenciesPart = next(hasTransparencies ? faceCount : 0);
  const cornerDeltas = next(cornersLength);
  const colorsPart = next(faceCount * 2);
  const anchorTriangles = readTriangles(
    anchorCount,
    () => true,
  )(next(anchorCount * 6));
  const vertices = readVertices(
    vertexCount,
    moves,
    next(xLength),
    next(yLength),
    next(zLength),
  );

  const corners = readCorners(faceCount, cornerTypes, cornerDeltas);
  const anchors = copyTriangles(corners);
  const kinds = new Int8Array(faceCount);
  const transparencies = new Int8Array(faceCount);
  const priorities =
    priority === PER_FACE ? new Int8Array(faceCount) : undefined;
  const colors = new Uint16Array(faceCount);
  const textures = new Uint16Array(faceCount).fill(NO_TEXTURE);
  for (let i = 0; i < faceCount; i++) {
    const color = colorsPart.u16();
    colors[i] = color;
    if (priorities) priorities[i] = prioritiesPart.i8();
    if (hasTransparencies) transparencies[i] = transparenciesPart.i8();
    if (!hasFlags) continue;
    const flags = flagsPart.u8();
    kinds[i] = flags & FLAT_FLAG;
    if (!(flags & TEXTURE_FLAG)) continue;
    colors[i] = 127;
    textures[i] = color;
    copyTriangle(anchors, i, anchorTriangles, flags >> 2);
  }

  return {
    vertices,
    faceCount,
    corners,
    anchors,
    kinds,
    transparencies,
    priorities,
    colors,
    textures,
  };
};

export const readModel = (bytes: Uint8Array): Model => {
  if (bytes.at(-2) === 0xff) {
    if (bytes.at(-1) === 0xfd) return readTexturedModel(bytes, true);
    if (bytes.at(-1) === 0xfe) return readPlainModel(bytes, true);
    if (bytes.at(-1) === 0xff) return readTexturedModel(bytes, false);
  }
  return readPlainModel(bytes, false);
};
