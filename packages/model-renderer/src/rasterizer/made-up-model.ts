import { GAME_UNITS_PER_GLTF_UNIT } from "../format";

type Color = readonly [number, number, number, number?];

export type Part = {
  /** From the left top, clockwise. A higher z is closer to the camera. */
  corners: readonly (readonly [x: number, y: number, z: number])[];
  color?: Color;
  priority?: number;
  /** How often its texture repeats in both directions */
  repeat?: number;
  texture?: number;
  /** How often both of its faces are there */
  layers?: number;
};

const CORNERS = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
] as const;

/** From left to right, from the ground up, and how close to the camera. */
export const plate = (
  [left, right]: readonly [number, number],
  [bottom, top]: readonly [number, number],
  depth = 0,
  more: Omit<Part, "corners"> = {},
): Part => ({
  corners: [
    [left, top, depth],
    [right, top, depth],
    [right, bottom, depth],
    [left, bottom, depth],
  ],
  ...more,
});

/**
 * A GLB like the plugin makes, that faces a camera with a yaw of PI. Its parts
 * share one list of corners. Everything is in it as often as `times` says.
 */
export function makeGlb(
  parts: readonly Part[],
  images: readonly Uint8Array[] = [],
  times = 1,
): Uint8Array {
  const views: { buffer: 0; byteOffset: number; byteLength: number }[] = [];
  const data: Uint8Array[] = [];
  let length = 0;
  const addView = (bytes: Uint8Array) => {
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
    padded.set(bytes);
    data.push(padded);
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    length += padded.length;
    return views.length - 1;
  };
  const accessors: object[] = [];
  const add = (type: string, size: number, numbers: number[]) => {
    const bufferView = addView(
      new Uint8Array(new Float32Array(numbers).buffer),
    );
    accessors.push({
      bufferView,
      componentType: 5126,
      count: numbers.length / size,
      type,
    });
    return accessors.length - 1;
  };

  const attributes = {
    POSITION: add(
      "VEC3",
      3,
      parts.flatMap(({ corners }) =>
        corners.flat().map((units) => units / GAME_UNITS_PER_GLTF_UNIT),
      ),
    ),
    COLOR_0: add(
      "VEC4",
      4,
      parts.flatMap(({ corners, color: [r, g, b, a = 1] = [1, 1, 1] }) =>
        corners.flatMap(() => [r, g, b, a]),
      ),
    ),
    _PRIORITY: add(
      "SCALAR",
      1,
      parts.flatMap(({ corners, priority = 0 }) => corners.map(() => priority)),
    ),
    TEXCOORD_0: add(
      "VEC2",
      2,
      parts.flatMap(({ repeat = 1 }) =>
        CORNERS.flat().map((corner) => corner * repeat),
      ),
    ),
  };
  const primitives = parts.map(({ layers = 1 }, part) => ({
    attributes,
    indices: add(
      "SCALAR",
      1,
      Array.from({ length: layers }, () => [0, 2, 1, 0, 3, 2])
        .flat()
        .map((corner) => part * CORNERS.length + corner),
    ),
    material: part,
  }));
  return pack(
    {
      scene: 0,
      scenes: [{ nodes: Array.from({ length: times }, () => 0) }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives }],
      materials: parts.map(({ color, texture }) => ({
        alphaMode: color?.[3] === undefined ? "OPAQUE" : "BLEND",
        pbrMetallicRoughness:
          texture === undefined ? {} : { baseColorTexture: { index: texture } },
      })),
      textures: images.map((_, source) => ({ source })),
      images: images.map((image) => ({ bufferView: addView(image) })),
      accessors,
      bufferViews: views,
    },
    data,
  );
}

function pack(json: object, data: readonly Uint8Array[]): Uint8Array {
  const text = JSON.stringify(json);
  const head = new TextEncoder().encode(
    text.padEnd(Math.ceil(text.length / 4) * 4),
  );
  const body = new Uint8Array(data.flatMap((bytes) => [...bytes]));
  const file = new Uint8Array(28 + head.length + body.length);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, head.length, 0x4e4f534a].forEach((word, i) =>
    view.setUint32(i * 4, word, true),
  );
  file.set(head, 20);
  view.setUint32(20 + head.length, body.length, true);
  view.setUint32(24 + head.length, 0x004e4942, true);
  file.set(body, 28 + head.length);
  return file;
}
