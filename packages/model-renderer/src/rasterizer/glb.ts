import { GAME_UNITS_PER_GLTF_UNIT, GLB_MAGIC } from "../format";
import { Budget, MAX_NUMBERS, MAX_PARTS } from "./limits";
import type { ParsedModel } from "./ply";
import { decodeTextures } from "./textures";

/**
 * Parses the binary glTF models the plugin uploads into the flat
 * vertex-color triangle soup the rasterizer consumes.
 *
 * Faithful to geometry, vertex colors, textures and per-face translucency.
 *
 * Output is in the same coordinate space parsePly produces, so everything
 * downstream (yaw conventions, body framing) applies unchanged. The
 * exporter writes game space as (x, -y, -z) where the PLY writer emitted
 * (x, z, -y) — a quarter turn about X apart — and scales its root node by
 * 1/128 to keep vertex integers exact. Both are undone here.
 */
export async function parseGlb(
  data: ArrayBuffer | Uint8Array,
): Promise<ParsedModel> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (view.getUint32(0, true) !== GLB_MAGIC) {
    throw new Error("Invalid GLB: bad magic");
  }

  // Chunk walk: JSON first, then (optionally) BIN.
  let offset = 12;
  let json: GltfDocument | null = null;
  let bin: Uint8Array | null = null;
  while (offset + 8 <= bytes.length) {
    const chunkLength = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunk = bytes.subarray(offset + 8, offset + 8 + chunkLength);
    if (chunkType === CHUNK_JSON) {
      json = JSON.parse(new TextDecoder().decode(chunk)) as GltfDocument;
    } else if (chunkType === CHUNK_BIN) {
      bin = chunk;
    }
    offset += 8 + chunkLength + ((4 - (chunkLength % 4)) % 4);
  }
  if (!json) {
    throw new Error("Invalid GLB: missing JSON chunk");
  }

  const soup: Soup = {
    positions: [],
    colors: [],
    indices: [],
    lifts: [],
    uvs: [],
    alphas: [],
    images: [],
  };

  const doc = new GltfReader(json, bin);
  const scene = json.scenes?.[json.scene ?? 0];
  for (const nodeIndex of scene?.nodes ?? []) {
    visitNode(doc, nodeIndex, IDENTITY, soup);
  }

  const images = await decodeTextures(
    soup.images.filter((image) => image !== NO_IMAGE),
    (image) => doc.imageAt(image),
  );
  const lifts = Float32Array.from(soup.lifts);
  // What misses its texture is grey, so let what lies under it win.
  const bare = soup.images.flatMap((image, face) =>
    image === NO_IMAGE || images.has(image) ? [] : [face],
  );
  for (const face of bare) {
    for (const corner of [0, 1, 2]) {
      lifts[soup.indices[face * 3 + corner]!] = -LIFT;
    }
  }
  return {
    positions: Int16Array.from(soup.positions, (v) => Math.round(v)),
    colors: Uint8Array.from(soup.colors),
    indices: Uint32Array.from(soup.indices),
    lifts,
    alphas: Float32Array.from(soup.alphas),
    showsBacks: bare.length > 0,
    ...(images.size > 0 && {
      textures: {
        uvs: Float32Array.from(soup.uvs),
        ofFaces: soup.images.map((image) => images.get(image)),
      },
    }),
  };
}

type Soup = {
  positions: number[];
  colors: number[];
  indices: number[];
  lifts: number[];
  uvs: number[];
  /** Per face */
  alphas: number[];
  /** Per face, which image of the file is on it */
  images: number[];
};

/** What we make of it: a position, a color, a lift and two for a texture. */
const NUMBERS_OF_A_VERTEX = 9;

const NO_IMAGE = -1;
const UNREADABLE_IMAGE = -2;

/**
 * In game units, per step of priority. Only settles which of two parts that lie
 * on each other is on top, like a mask on a face. The website has more, which
 * brings out a buried amulet, but hides a scarf behind a cape.
 */
const LIFT = 0.05;
const MAX_PRIORITY = 11;

const CHUNK_JSON = 0x4e4f534a; // "JSON"
const CHUNK_BIN = 0x004e4942; // "BIN\0"

type GltfDocument = {
  scene?: number;
  scenes?: { nodes?: number[] }[];
  nodes?: {
    children?: number[];
    mesh?: number;
    matrix?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }[];
  meshes?: {
    primitives: {
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode?: number;
    }[];
  }[];
  materials?: {
    alphaMode?: string;
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      baseColorTexture?: { index: number };
    };
  }[];
  textures?: { source?: number }[];
  images?: { bufferView?: number }[];
  accessors?: {
    bufferView?: number;
    byteOffset?: number;
    componentType: number;
    normalized?: boolean;
    count: number;
    type: string;
  }[];
  bufferViews?: {
    buffer: number;
    byteOffset?: number;
    byteLength: number;
    byteStride?: number;
  }[];
};

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const COMPONENTS_PER_TYPE: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
};

type Accessor = { values: Float32Array; components: number };

class GltfReader {
  readonly json: GltfDocument;
  readonly bin: Uint8Array | null;
  readonly parts = new Budget("parts", MAX_PARTS);
  readonly numbers = new Budget("numbers", MAX_NUMBERS);
  private readonly accessors = new Map<number, Accessor>();

  constructor(json: GltfDocument, bin: Uint8Array | null) {
    this.json = json;
    this.bin = bin;
  }

  /** Once, as the parts of a model share them. */
  readAccessor(index: number): Accessor {
    const known = this.accessors.get(index);
    if (known) return known;
    const accessor = this.decodeAccessor(index);
    this.accessors.set(index, accessor);
    return accessor;
  }

  /**
   * Reads an accessor into numbers. Normalized integer types come back in
   * 0..1 (or -1..1), floats as-is.
   */
  private decodeAccessor(index: number): Accessor {
    const accessor = this.json.accessors?.[index];
    if (!accessor) throw new Error(`Invalid GLB: missing accessor ${index}`);
    const components = COMPONENTS_PER_TYPE[accessor.type] ?? 1;
    this.numbers.spend(accessor.count * components);
    const values = new Float32Array(accessor.count * components);

    const bufferView =
      accessor.bufferView != null
        ? this.json.bufferViews?.[accessor.bufferView]
        : undefined;
    if (!bufferView || !this.bin) return { values, components };

    const componentSize = COMPONENT_SIZES[accessor.componentType] ?? 4;
    const stride = bufferView.byteStride ?? components * componentSize;
    const base =
      this.bin.byteOffset +
      (bufferView.byteOffset ?? 0) +
      (accessor.byteOffset ?? 0);
    const view = new DataView(this.bin.buffer);

    for (let i = 0; i < accessor.count; i++) {
      for (let c = 0; c < components; c++) {
        const at = base + i * stride + c * componentSize;
        values[i * components + c] = readComponent(
          view,
          at,
          accessor.componentType,
          accessor.normalized ?? false,
        );
      }
    }
    return { values, components };
  }

  imageAt(index: number): Uint8Array | undefined {
    const view =
      this.json.bufferViews?.[this.json.images?.[index]?.bufferView ?? -1];
    if (!view) return undefined;
    const { byteOffset = 0, byteLength } = view;
    return this.bin?.subarray(byteOffset, byteOffset + byteLength);
  }

  /** Nothing when it can't be read: the model is drawn without it then. */
  readOptional(index: number | undefined): Float32Array | undefined {
    try {
      return index == null ? undefined : this.readAccessor(index).values;
    } catch {
      return undefined;
    }
  }
}

const COMPONENT_SIZES: Record<number, number> = {
  5120: 1, // byte
  5121: 1, // unsigned byte
  5122: 2, // short
  5123: 2, // unsigned short
  5125: 4, // unsigned int
  5126: 4, // float
};

function readComponent(
  view: DataView,
  at: number,
  componentType: number,
  normalized: boolean,
): number {
  switch (componentType) {
    case 5120:
      return normalized
        ? Math.max(view.getInt8(at) / 127, -1)
        : view.getInt8(at);
    case 5121:
      return normalized ? view.getUint8(at) / 255 : view.getUint8(at);
    case 5122:
      return normalized
        ? Math.max(view.getInt16(at, true) / 32767, -1)
        : view.getInt16(at, true);
    case 5123:
      return normalized
        ? view.getUint16(at, true) / 65535
        : view.getUint16(at, true);
    case 5125:
      return view.getUint32(at, true);
    case 5126:
      return view.getFloat32(at, true);
    default:
      return 0;
  }
}

function visitNode(
  doc: GltfReader,
  nodeIndex: number,
  parent: number[],
  soup: Soup,
): void {
  // Also what isn't there or isn't drawn: a small file can repeat that often.
  doc.parts.spend(1);
  const node = doc.json.nodes?.[nodeIndex];
  if (!node) return;

  const world = multiply(parent, nodeMatrix(node));

  if (node.mesh != null) {
    const mesh = doc.json.meshes?.[node.mesh];
    for (const primitive of mesh?.primitives ?? []) {
      doc.parts.spend(1);
      // Only triangles (the default mode) — the exporter emits nothing else.
      if (primitive.mode != null && primitive.mode !== 4) continue;
      appendPrimitive(doc, primitive, world, soup);
    }
  }

  for (const child of node.children ?? []) {
    visitNode(doc, child, world, soup);
  }
}

function appendPrimitive(
  doc: GltfReader,
  primitive: {
    attributes: Record<string, number>;
    indices?: number;
    material?: number;
  },
  world: number[],
  soup: Soup,
): void {
  const { positions, colors, indices } = soup;
  const positionAccessor = primitive.attributes["POSITION"];
  if (positionAccessor == null) return;
  const position = doc.readAccessor(positionAccessor);

  const colorAccessor = primitive.attributes["COLOR_0"];
  const color = colorAccessor != null ? doc.readAccessor(colorAccessor) : null;

  const { alphaMode, pbrMetallicRoughness: material } =
    doc.json.materials?.[primitive.material ?? -1] ?? {};
  const factor = material?.baseColorFactor ?? [1, 1, 1, 1];

  const texture = doc.json.textures?.[material?.baseColorTexture?.index ?? -1];
  const uvs = texture && doc.readOptional(primitive.attributes["TEXCOORD_0"]);
  const image = material?.baseColorTexture
    ? ((uvs && texture?.source) ?? UNREADABLE_IMAGE)
    : NO_IMAGE;

  const priorities = doc.readOptional(primitive.attributes["_PRIORITY"]);

  const addVertex = (i: number): number => {
    doc.numbers.spend(NUMBERS_OF_A_VERTEX);
    const x = position.values[i * 3]!;
    const y = position.values[i * 3 + 1]!;
    const z = position.values[i * 3 + 2]!;

    // Node transform into glTF world space...
    const wx = world[0]! * x + world[4]! * y + world[8]! * z + world[12]!;
    const wy = world[1]! * x + world[5]! * y + world[9]! * z + world[13]!;
    const wz = world[2]! * x + world[6]! * y + world[10]! * z + world[14]!;

    // ...then a quarter turn about X into PLY space, back in game units.
    positions.push(
      wx * GAME_UNITS_PER_GLTF_UNIT,
      -wz * GAME_UNITS_PER_GLTF_UNIT,
      wy * GAME_UNITS_PER_GLTF_UNIT,
    );

    // The plugin writes sRGB bytes into COLOR_0 (the site's loader decodes
    // them to linear for three's pipeline, which re-encodes on output) —
    // for a PNG they can pass straight through, exactly like PLY colors.
    for (const channel of [0, 1, 2]) {
      const value =
        color?.values[i * color.components + channel] ?? factor[channel] ?? 1;
      colors.push(Math.round(Math.min(1, Math.max(0, value)) * 255));
    }
    soup.lifts.push(Math.min(priorities?.[i] ?? 0, MAX_PRIORITY) * LIFT);
    soup.uvs.push(uvs?.[i * 2] ?? 0, uvs?.[i * 2 + 1] ?? 0);
    return positions.length / 3 - 1;
  };

  const alphaOf = (i: number): number => {
    if (alphaMode !== "BLEND") return 1;
    if (color?.components !== 4) return factor[3] ?? 1;
    return color.values[i * 4 + 3] ?? 1;
  };

  // Parts of a model share their vertices, so only take the ones of this part.
  const added = new Map<number, number>();
  const vertexOf = (i: number): number => {
    const known = added.get(i);
    if (known !== undefined) return known;
    const vertex = addVertex(i);
    added.set(i, vertex);
    return vertex;
  };

  const corners =
    primitive.indices == null
      ? undefined
      : doc.readAccessor(primitive.indices).values;
  const count = corners?.length ?? Math.floor(position.values.length / 3);
  doc.numbers.spend(count);
  for (let f = 0; f + 2 < count; f += 3) {
    const face = [f, f + 1, f + 2].map((i) => corners?.[i] ?? i);
    const alpha = face.reduce((sum, i) => sum + alphaOf(i), 0) / 3;
    if (!(alpha > 0)) continue;
    soup.images.push(image);
    soup.alphas.push(Math.min(alpha, 1));
    indices.push(...face.map(vertexOf));
  }
}

function nodeMatrix(node: {
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}): number[] {
  if (node.matrix) return node.matrix;

  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];

  // Column-major TRS, the glTF convention.
  const x2 = qx + qx;
  const y2 = qy + qy;
  const z2 = qz + qz;
  const xx = qx * x2;
  const xy = qx * y2;
  const xz = qx * z2;
  const yy = qy * y2;
  const yz = qy * z2;
  const zz = qz * z2;
  const wx = qw * x2;
  const wy = qw * y2;
  const wz = qw * z2;

  return [
    (1 - (yy + zz)) * sx,
    (xy + wz) * sx,
    (xz - wy) * sx,
    0,
    (xy - wz) * sy,
    (1 - (xx + zz)) * sy,
    (yz + wx) * sy,
    0,
    (xz + wy) * sz,
    (yz - wx) * sz,
    (1 - (xx + yy)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

/** Column-major 4x4 multiply: result = a * b. */
function multiply(a: number[], b: number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[k * 4 + row]! * b[col * 4 + k]!;
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}
