import { expect, it } from "vitest";

import {
  LOOKS_LEFT,
  type RenderOptions,
  encodePng,
  parseModel,
  renderModelToPng,
  renderScene,
} from ".";
import { MAX_TEXTURES } from "./limits";
import { type Part, makeGlb, plate } from "./made-up-model";
import { encode } from "./png";

const SIZE = 100;
const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const NOTHING = [0, 0, 0, 0];

const textureOf = (width: number, ...pixels: number[][]) =>
  encodePng(
    Uint8ClampedArray.from(pixels.flat()),
    width,
    pixels.length / width,
  );

const draw = async (
  glb: Uint8Array,
  options: Partial<RenderOptions & { yaw: number }> = {},
) => {
  const { yaw = Math.PI, ...rest } = options;
  const rgba = renderScene([{ model: await parseModel(glb), yaw }], {
    width: SIZE,
    height: SIZE,
    supersample: 1,
    ...rest,
  });
  return pictureOf(rgba);
};

const pictureOf = (rgba: Uint8ClampedArray) => {
  const at = (x: number, y: number) => {
    const start = (Math.floor(y * SIZE) * SIZE + Math.floor(x * SIZE)) * 4;
    return [...rgba.subarray(start, start + 4)];
  };
  /** The box around everything of this color, in parts of the picture. */
  const boxOf = (color: number[]) => {
    const places = Array.from({ length: SIZE * SIZE }, (_, i) => i).filter(
      (i) => color.every((value, c) => rgba[i * 4 + c] === value),
    );
    const xs = places.map((i) => (i % SIZE) / SIZE);
    const ys = places.map((i) => Math.floor(i / SIZE) / SIZE);
    return {
      pixels: places.length,
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
  };
  return { rgba, at, boxOf };
};

const wall = (more: Omit<Part, "corners">) =>
  plate([-50, 50], [0, 100], 0, more);

it("repeats a texture", async () => {
  const stripes = await textureOf(2, RED, GREEN);
  const { at } = await draw(
    makeGlb([wall({ texture: 0, repeat: 2 })], [stripes]),
  );
  expect([0.15, 0.4, 0.6, 0.85].map((x) => at(x, 0.5))).toEqual([
    RED,
    GREEN,
    RED,
    GREEN,
  ]);
});

it("shows what is behind the see-through part of a texture", async () => {
  const half = await textureOf(2, RED, NOTHING);
  const { at } = await draw(
    makeGlb(
      [
        plate([-50, 50], [0, 100], 10, { texture: 0 }),
        plate([-50, 50], [0, 100], 0, { color: [0, 0, 1] }),
      ],
      [half],
    ),
  );
  expect([at(0.25, 0.5), at(0.75, 0.5)]).toEqual([RED, BLUE]);
});

it("multiplies a texture with the color of its part", async () => {
  const texture = await textureOf(1, [200, 100, 50, 255]);
  const { at } = await draw(
    makeGlb([wall({ texture: 0, color: [0.5, 1, 0] })], [texture]),
  );
  expect(at(0.5, 0.5)).toEqual([100, 100, 0, 255]);
});

const fakePng = (width: number, height: number, bytes: number) =>
  encode({
    width,
    height,
    colorType: 6,
    pixels: new Uint8Array(bytes),
  });
const cutOff = async () => (await textureOf(1, RED)).subarray(0, 40);

it.each([
  ["no bytes", async () => new Uint8Array()],
  ["no image", async () => new Uint8Array(100).fill(7)],
  ["cut off", cutOff],
  ["far too large", () => fakePng(2000, 2000, 16_000_000)],
  ["larger than it says", () => smallOutside(50_000_000)],
  ["smaller than it says", () => smallOutside(4)],
])("draws a part in its own color with a texture of %s", async (_, make) => {
  const png = await make();
  const { at } = await draw(
    makeGlb([wall({ texture: 0, color: [1, 0, 0] })], [png]),
  );
  expect(at(0.5, 0.5)).toEqual(RED);
});

it("shows the lining of a cape from behind when its texture can't be read", async () => {
  const cape = (png: Uint8Array) => {
    const lining = wall({ color: [1, 0, 0], priority: 2 });
    return makeGlb(
      [
        { ...lining, corners: lining.corners.toReversed() },
        wall({ texture: 0, color: [0.5, 0.5, 0.5], priority: 9 }),
      ],
      [png],
    );
  };
  const broken = await draw(cape(new Uint8Array(100)));
  expect(broken.at(0.5, 0.5)).toEqual(RED);
  const whole = await draw(cape(await textureOf(1, [0, 255, 0, 255])));
  expect(whole.at(0.5, 0.5)).toEqual([0, 128, 0, 255]);
});

/** Says that it is 8 by 8. */
async function smallOutside(bytes: number) {
  const png = await fakePng(1, 1, bytes);
  const view = new DataView(png.buffer);
  view.setUint32(16, 8);
  view.setUint32(20, 8);
  return png;
}

it("reads only so many textures", async () => {
  const texture = await textureOf(1, GREEN);
  const parts = Array.from({ length: MAX_TEXTURES + 1 }, (_, i) =>
    wall({ texture: i }),
  );
  const { textures } = await parseModel(
    makeGlb(
      parts,
      parts.map(() => texture),
    ),
  );
  expect(new Set(textures?.ofFaces.filter(Boolean)).size).toBe(MAX_TEXTURES);
  expect(textures?.ofFaces.at(-1)).toBeUndefined();
});

it("draws models without textures, in both formats", async () => {
  const glb = await draw(makeGlb([wall({ color: [1, 0, 0] })]));
  expect(glb.at(0.5, 0.5)).toEqual(RED);
  const ply = await renderModelToPng(redPly(), {
    width: 10,
    height: 10,
    yaw: 0,
  });
  expect(ply.length).toBeGreaterThan(0);
});

function redPly(): Uint8Array {
  const header = new TextEncoder().encode(
    "ply\nformat binary_little_endian 1.0\nelement vertex 3\nelement face 1\nend_header\n",
  );
  const file = new Uint8Array(header.length + 3 * 9 + 7);
  const view = new DataView(file.buffer);
  file.set(header);
  [
    [0, 0],
    [50, 100],
    [100, 0],
  ].forEach(([x = 0, z = 0], i) => {
    const at = header.length + i * 9;
    view.setInt16(at, x, true);
    view.setInt16(at + 4, z, true);
    file[at + 6] = 255;
  });
  const face = header.length + 27;
  file[face] = 3;
  [0, 1, 2].forEach((corner, i) =>
    view.setInt16(face + 1 + i * 2, corner, true),
  );
  return file;
}

it("puts the part with the highest priority on top of one in the same place", async () => {
  const mask = { priority: 10, color: [0, 1, 0] } as const;
  const face = { priority: 7, color: [1, 0, 0] } as const;
  const slanted = (more: Omit<Part, "corners">): Part => ({
    corners: [
      [-50, 100, 30],
      [50, 100, -20],
      [50, 0, 10],
      [-50, 0, 60],
    ],
    ...more,
  });
  for (const parts of [
    [mask, face],
    [face, mask],
  ]) {
    const { boxOf } = await draw(makeGlb(parts.map(slanted)));
    expect(boxOf(RED).pixels).toBe(0);
    expect(boxOf(GREEN).pixels).toBeGreaterThan(SIZE * SIZE * 0.5);
  }
});

it("puts the last part on top when nothing else decides", async () => {
  // On the same slope, with other corners.
  const on = (left: number, right: number, color: Part["color"]): Part => ({
    corners: [
      [left, 100, left / 2],
      [right, 100, right / 2],
      [right, 0, right / 2 + 24],
      [left, 0, left / 2 + 24],
    ],
    ...(color && { color }),
  });
  const { boxOf } = await draw(
    makeGlb([on(-50, 50, [1, 0, 0]), on(-30, 28, [0, 1, 0])]),
  );
  const { pixels, left, right, top, bottom } = boxOf(GREEN);
  const box = (right - left) * (bottom - top) * SIZE * SIZE;
  expect(pixels / box).toBeGreaterThan(0.9);
});

it("keeps a part with a high priority behind what is in front of it", async () => {
  const { at } = await draw(
    makeGlb([
      plate([-50, 50], [0, 100], 0, { priority: 11, color: [0, 1, 0] }),
      plate([-50, 50], [0, 100], 1, { color: [1, 0, 0] }),
    ]),
  );
  expect(at(0.5, 0.5)).toEqual(RED);
});

it("doesn't draw a part from behind", async () => {
  const glb = makeGlb([wall({ color: [1, 0, 0] })]);
  expect((await draw(glb, { yaw: 0 })).boxOf(RED).pixels).toBe(0);
});

it("isn't mirrored, and looks to the left in our pictures", async () => {
  const glb = makeGlb([
    plate([-50, 0], [0, 100], 0, { color: [1, 0, 0] }),
    plate([0, 50], [0, 100], 0, { color: [0, 1, 0] }),
    plate([-5, 5], [40, 60], 40, { color: [0, 0, 1] }),
  ]);
  const { at, boxOf } = await draw(glb);
  expect([at(0.2, 0.5), at(0.8, 0.5)]).toEqual([RED, GREEN]);
  const turned = await draw(glb, { yaw: LOOKS_LEFT });
  expect(turned.boxOf(BLUE).right).toBeLessThan(boxOf(BLUE).left);
});

it("blends what is see-through over all that is behind it", async () => {
  const solid = wall({ color: [1, 0, 0] });
  const green = plate([-50, 50], [0, 100], 10, { color: [0, 1, 0, 0.5] });
  const blue = plate([-50, 50], [0, 100], 20, { color: [0, 0, 1, 0.5] });
  for (const parts of [
    [solid, green, blue],
    [blue, green, solid],
  ]) {
    const { at } = await draw(makeGlb(parts));
    expect(at(0.5, 0.5)).toEqual([64, 64, 127, 255]);
  }
  const alone = await draw(makeGlb([green]));
  expect(alone.at(0.5, 0.5)).toEqual([0, 255, 0, 128]);
});

it("only leaves out of a texture what has no alpha at all", async () => {
  const texture = await textureOf(2, [255, 0, 0, 22], [0, 255, 0, 0]);
  const { at } = await draw(makeGlb([wall({ texture: 0 })], [texture]));
  expect([at(0.25, 0.5), at(0.75, 0.5)]).toEqual([RED, NOTHING]);
});

it("draws a model of many parts that share their corners", async () => {
  const model = await parseModel(makeGlb(pieces(800, 0, 0)));
  expect(model.positions).toHaveLength(400 * 4 * 3);
});

it.each([
  ["one large part", [wall({ layers: 1_000 })], 200],
  ["many parts", Array.from({ length: 90 }, () => wall({})), 200],
])("doesn't read a small file that repeats %s", async (_, parts, times) => {
  await expect(parseModel(makeGlb(parts, [], times))).rejects.toThrow(
    "too many",
  );
});

it("looks from 8 degrees above", async () => {
  // The top of a box of 100 by 100 by 100, above its front.
  const { boxOf } = await draw(
    makeGlb([
      plate([-50, 50], [0, 100], 50, { color: [1, 0, 0] }),
      {
        corners: [
          [-50, 100, -50],
          [50, 100, -50],
          [50, 100, 50],
          [-50, 100, 50],
        ],
        color: [0, 1, 0],
      },
    ]),
  );
  const [front, top] = [boxOf(RED), boxOf(GREEN)];
  expect(top.bottom).toBeLessThan(front.top);
  const shown = (top.bottom - top.top) / (front.bottom - front.top);
  expect(shown).toBeCloseTo(Math.tan((8 * Math.PI) / 180), 1);
});

const BODY = { color: [0, 0, 1] } as const;
const HEAD = { color: [1, 0, 0] } as const;

/** With a head of 40 high that is red. */
const person = (headTop: number, x = 0) => [
  plate([x - 30, x + 30], [0, headTop - 40], 0, BODY),
  plate([x - 18, x + 18], [headTop - 40, headTop], 0, HEAD),
];

const CARD: Partial<RenderOptions> = {
  cropTop: 0.28,
  cropRef: "body",
  fit: "height",
  centerOn: "head",
};

it("goes down to a head that is low, and comes no closer", async () => {
  const standing = (await draw(makeGlb(person(202)), CARD)).boxOf(RED);
  const mining = (await draw(makeGlb(person(168)), CARD)).boxOf(RED);
  expect(mining).toEqual(standing);
  expect(standing.top).toBeLessThan(0.06);
});

it("goes to the head that is above the player, not to what is beside it", async () => {
  const alone = (await draw(makeGlb(person(168)), CARD)).boxOf(RED);
  const armed = await draw(
    makeGlb([
      ...person(168),
      plate([30, 200], [130, 145], 0, { color: [0, 1, 0] }),
      plate([90, 120], [100, 300], 0, { color: [0, 1, 0] }),
    ]),
    CARD,
  );
  expect(armed.boxOf(RED)).toEqual(alone);
});

/** Many small ones in one place, like the game makes a hat or a beard of. */
const pieces = (
  count: number,
  x: number,
  y: number,
  more: Omit<Part, "corners"> = HEAD,
) =>
  Array.from({ length: count / 2 }, (_, i) =>
    plate([x + (i % 4) * 3 - 6, x + (i % 4) * 3], [y - 4, y + 4], i % 3, more),
  );

/** In the order of the game: a hat first, a beard last. */
const inOrder = (
  hat: readonly [x: number, y: number],
  beard: readonly [x: number, y: number],
  between: readonly Part[],
  more: { hat?: Omit<Part, "corners">; beard?: Omit<Part, "corners"> } = {},
) => [
  ...pieces(30, ...hat, more.hat),
  ...between,
  ...pieces(280, 0, 20, BODY),
  ...pieces(10, ...beard, more.beard),
];

const GREEN_PART = { color: [0, 1, 0] } as const;
const LYING = [plate([-90, 60], [10, 40], 0, BODY)];

it("shows who lies down as large as who stands", async () => {
  const boxOf = async (parts: readonly Part[]) =>
    (await draw(makeGlb(parts), CARD)).boxOf(GREEN);
  const standing = await boxOf(
    inOrder([0, 180], [0, 165], person(202), { hat: GREEN_PART }),
  );
  const byHat = await boxOf(
    inOrder([90, 30], [-80, 10], LYING, { hat: GREEN_PART }),
  );
  const byBeard = await boxOf(
    inOrder([-20, 20], [80, 40], LYING, { beard: GREEN_PART }),
  );
  const widthOf = ({ left, right }: typeof standing) => right - left;
  for (const head of [byHat, byBeard]) {
    expect(widthOf(head)).toBeCloseTo(widthOf(standing), 1);
    expect((head.left + head.right) / 2).toBeCloseTo(0.5, 1);
    expect(Math.abs(head.top - standing.top)).toBeLessThan(0.1);
  }
});

it("shows all of what isn't a player", async () => {
  const facet = plate([-90, -89], [0, 1], 0, BODY);
  const crystal = [...Array.from({ length: 200 }, () => facet), ...LYING];
  for (const parts of [LYING, crystal]) {
    const { boxOf } = await draw(makeGlb(parts), CARD);
    const { left, right } = boxOf(BLUE);
    expect(left).toBeGreaterThan(0);
    expect(right).toBeLessThan(0.99);
    expect(right - left).toBeGreaterThan(0.8);
  }
});

it("goes to the hat when something else is where the head should be", async () => {
  const { boxOf } = await draw(
    makeGlb(
      inOrder(
        [50, 190],
        [-25, 5],
        [
          plate([-30, 30], [0, 162], 0, BODY),
          plate([30, 70], [150, 200], 0, GREEN_PART),
          plate([-10, 10], [162, 210], 0, BODY),
        ],
      ),
    ),
    CARD,
  );
  const { left, right } = boxOf(GREEN);
  expect((left + right) / 2).toBeCloseTo(0.5, 1);
});

it("looks at the player, and not at their pet", async () => {
  const player = await parseModel(makeGlb(person(202)));
  const pet = await parseModel(
    makeGlb([plate([-20, 20], [0, 60], 0, { color: [0, 1, 0] })]),
  );
  const options = { ...CARD, width: SIZE, height: SIZE, supersample: 1 };
  const alone = pictureOf(
    renderScene([{ model: player, yaw: Math.PI }], options),
  );
  const together = pictureOf(
    renderScene(
      [
        { model: pet, yaw: Math.PI, offsetX: 90 },
        { model: player, yaw: Math.PI },
      ],
      options,
    ),
  );
  expect(together.boxOf(RED)).toEqual(alone.boxOf(RED));
});

it("shows both heads of two players", async () => {
  const [tall, low] = await Promise.all(
    [202, 168].map((top) => parseModel(makeGlb(person(top)))),
  );
  const { at } = pictureOf(
    renderScene(
      [
        { model: tall!, yaw: Math.PI, offsetX: -40 },
        { model: low!, yaw: Math.PI, offsetX: 40 },
      ],
      { ...CARD, width: SIZE, height: SIZE, supersample: 1 },
    ),
  );
  expect([at(0.1, 0.1), at(0.9, 0.5)]).toEqual([RED, RED]);
});
