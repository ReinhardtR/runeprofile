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

/** A GLB like the plugin makes, that faces a camera without any yaw. */
export function makeGlb(
  parts: readonly Part[],
  images: readonly Uint8Array[] = [],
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

  const primitives = parts.map((part) => ({
    attributes: {
      POSITION: add(
        "VEC3",
        3,
        part.corners.flatMap(([x, y, z]) =>
          [x, y, -z].map((units) => units / GAME_UNITS_PER_GLTF_UNIT),
        ),
      ),
      COLOR_0: add(
        "VEC4",
        4,
        part.corners.flatMap(() => {
          const [r, g, b, a = 1] = part.color ?? [1, 1, 1];
          return [r, g, b, a];
        }),
      ),
      _PRIORITY: add(
        "SCALAR",
        1,
        part.corners.map(() => part.priority ?? 0),
      ),
      ...(part.texture !== undefined && {
        TEXCOORD_0: add(
          "VEC2",
          2,
          CORNERS.flat().map((corner) => corner * (part.repeat ?? 1)),
        ),
      }),
    },
    indices: add("SCALAR", 1, [0, 1, 2, 0, 2, 3]),
    ...(part.texture !== undefined && { material: part.texture }),
  }));
  return pack(
    {
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives }],
      materials: images.map((_, index) => ({
        pbrMetallicRoughness: { baseColorTexture: { index } },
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
