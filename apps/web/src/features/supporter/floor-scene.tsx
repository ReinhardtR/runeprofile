import { useFrame } from "@react-three/fiber";
import React from "react";
import {
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  Vector3,
} from "three";

import { Backdrop } from "@runeprofile/runescape";

import { BACKDROP_SCENES, CircleDesign } from "~/features/supporter/backdrops";

/** Clear of the shadow, which lies on the same floor. */
const FLOOR_LIFT = 0.01;
const TURN = Math.PI * 2;
const TURN_SPEED = 0.15;
/** The game animates its effects in steps, not smoothly. */
const STEPS_PER_SECOND = 12;

/**
 * What a backdrop puts at the player's feet: a circle or a ring of fire. Drawn
 * like the game's own spell effects, from a few flat polygons in solid colors.
 */
export function FloorScene({
  backdrop,
  isAnimating,
}: {
  backdrop: Backdrop;
  isAnimating: boolean;
}) {
  const scene = React.useMemo(() => createScene(backdrop), [backdrop]);
  React.useEffect(() => () => scene.dispose(), [scene]);

  const time = React.useRef(20);
  useFrame((_, delta) => {
    if (isAnimating) time.current += Math.min(delta, 0.1);
    scene.update(
      Math.floor(time.current * STEPS_PER_SECOND) / STEPS_PER_SECOND,
    );
  });

  return scene.meshes.map((mesh) => (
    <primitive key={mesh.uuid} object={mesh} />
  ));
}

function createScene(backdrop: Backdrop) {
  const { colors, ...scene } = BACKDROP_SCENES[backdrop];
  const [light, mid, dark] = colors.map((color) => new Color(color)) as [
    Color,
    Color,
    Color,
  ];

  const shape = new FlatShape(light, mid, dark);
  DRAWINGS[scene.kind === "fire" ? "fire" : scene.design](shape);
  const floor = new Mesh(
    shape.build(),
    new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  floor.position.y = FLOOR_LIFT;
  floor.renderOrder = -1;

  const parts =
    scene.kind === "fire"
      ? [createFlames(mid, dark, 1), createFlames(light, mid, 0.55)]
      : [createMotes(light, mid)];

  const meshes = [floor, ...parts.map((part) => part.mesh)];
  for (const { mesh } of parts) mesh.frustumCulled = false;

  return {
    meshes,
    update(time: number) {
      if (scene.kind === "circle") floor.rotation.y = time * TURN_SPEED;
      for (const { mesh, place } of parts) {
        for (let i = 0; i < mesh.count; i++)
          mesh.setMatrixAt(i, place(i, time));
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.geometry.dispose();
        (mesh.material as MeshBasicMaterial).dispose();
      }
      parts.forEach(({ mesh }) => mesh.dispose());
    },
  };
}

/* ---------- the parts that move ---------- */

type Part = {
  mesh: InstancedMesh;
  place: (index: number, time: number) => Matrix4;
};

/** The same "random" number every time, from 0 to 1. */
const vary = (index: number, seed: number) =>
  Math.abs(Math.sin(index * 127.1 + seed * 311.7) * 43758.5453) % 1;

/** Gives every face its own shade, which is what makes it look low-poly. */
function shadeFaces(source: BufferGeometry, from: Color, to: Color) {
  const geometry = source.toNonIndexed();
  source.dispose();
  const count = geometry.getAttribute("position").count;
  const colors = Array.from({ length: count }, (_, vertex) =>
    from
      .clone()
      .lerp(to, [0.15, 0.75, 0.45, 1][Math.floor(vertex / 3) % 4]!)
      .toArray(),
  );
  geometry.setAttribute("color", new Float32BufferAttribute(colors.flat(), 3));
  return geometry;
}

const FLAMES = 11;

/** Pointed flames in a ring that jump up and down. */
function createFlames(from: Color, to: Color, scale: number): Part {
  const cone = new ConeGeometry(0.2, 1, 4, 1, true).translate(0, 0.5, 0);
  const matrix = new Matrix4();
  return {
    mesh: new InstancedMesh(
      shadeFaces(cone, from, to),
      new MeshBasicMaterial({ vertexColors: true }),
      FLAMES,
    ),
    place(index, time) {
      const angle = ((index + vary(index, 1) * 0.5) / FLAMES) * TURN;
      const flicker = Math.sin(time * 7 + index * 2.4);
      const height = 0.24 + vary(index, 2) * 0.24 + flicker * 0.08;
      const width = 0.75 + vary(index, 3) * 0.35;
      // The inner flame stands a little in front, so it shows on the outside.
      const radius = 0.98 + (1 - scale) * 0.2;
      matrix.makeRotationY(angle + index);
      matrix.scale(
        new Vector3(width * scale, height * scale * 1.2, width * scale),
      );
      matrix.setPosition(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      return matrix;
    },
  };
}

const MOTES = 7;

/** A few small shards that lift off the circle. */
function createMotes(from: Color, to: Color): Part {
  const matrix = new Matrix4();
  return {
    mesh: new InstancedMesh(
      shadeFaces(new OctahedronGeometry(0.05), from, to),
      new MeshBasicMaterial({ vertexColors: true }),
      MOTES,
    ),
    place(index, time) {
      const age = (time / (3 + vary(index, 1) * 2) + vary(index, 2)) % 1;
      const angle = (index / MOTES) * TURN + time * TURN_SPEED;
      const size = Math.min(1, age * 6, (1 - age) * 3);
      matrix.makeRotationY(time * 2 + index);
      matrix.scale(new Vector3(size, size * 1.6, size));
      matrix.setPosition(
        Math.cos(angle) * 1.05,
        0.05 + age * 1.3,
        Math.sin(angle) * 1.05,
      );
      return matrix;
    },
  };
}

/* ---------- the drawings on the floor ---------- */

type Point = [x: number, z: number];
const polar = (turn: number, radius: number): Point => [
  Math.cos(turn * TURN) * radius,
  Math.sin(turn * TURN) * radius,
];

/** Collects flat polygons on the floor. Angles are in turns, from 0 to 1. */
class FlatShape {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  constructor(
    readonly light: Color,
    readonly mid: Color,
    readonly dark: Color,
  ) {}

  polygon(points: Point[], color: Color, shade = 1) {
    const { r, g, b } = color;
    for (let i = 1; i < points.length - 1; i++)
      for (const [x, z] of [points[0]!, points[i]!, points[i + 1]!]) {
        this.positions.push(x, 0, z);
        this.colors.push(r * shade, g * shade, b * shade);
      }
  }

  /** A ring of straight pieces. Every other one is a little darker. */
  ring(
    radius: number,
    width: number,
    color: Color,
    { pieces = 16, from = 0, to = 1 } = {},
  ) {
    for (let i = 0; i < pieces; i++) {
      const [a, b] = [i, i + 1].map((n) => from + (n / pieces) * (to - from));
      this.polygon(
        [
          polar(a!, radius),
          polar(b!, radius),
          polar(b!, radius - width),
          polar(a!, radius - width),
        ],
        color,
        i % 2 ? 0.82 : 1,
      );
    }
  }

  line([x1, z1]: Point, [x2, z2]: Point, width: number, color: Color) {
    const length = Math.hypot(x2 - x1, z2 - z1);
    const nx = ((z2 - z1) / length) * (width / 2);
    const nz = (-(x2 - x1) / length) * (width / 2);
    this.polygon(
      [
        [x1 + nx, z1 + nz],
        [x2 + nx, z2 + nz],
        [x2 - nx, z2 - nz],
        [x1 - nx, z1 - nz],
      ],
      color,
    );
  }

  /** A star burnt into the ground, with a colored edge. */
  star(points: number, step: number, radius: number, edge: Color) {
    for (const [width, color] of [
      [0.13, edge],
      [0.075, BURNT],
    ] as const)
      for (let i = 0; i < points; i++)
        this.line(
          polar(i / points, radius),
          polar((i + step) / points, radius),
          width,
          color,
        );
  }

  /** A burnt ring with a rim of loose, glowing pieces around it. */
  burntRing(radius: number, rim: Color, pieces = 18) {
    this.ring(radius, 0.12, BURNT);
    each(pieces, (turn, i) =>
      this.ring(radius + 0.05 + vary(i, 4) * 0.02, 0.055, rim, {
        pieces: 1,
        from: turn + 0.004,
        to: turn + (0.5 + vary(i, 5) * 0.5) / pieces,
      }),
    );
    // Bits of ground that broke off.
    each(9, (turn, i) =>
      this.spike(
        turn + vary(i, 6) * 0.08,
        radius + 0.1,
        radius + 0.17 + vary(i, 7) * 0.1,
        0.05,
        BURNT,
      ),
    );
  }

  /** A filled shape with a jagged edge. */
  jagged(points: number, outer: number, inner: number, color: Color) {
    each(points * 2, (turn, i) => {
      const [a, b] = i % 2 ? [inner, outer] : [outer, inner];
      this.polygon(
        [[0, 0], polar(turn, a), polar(turn + 0.5 / points, b)],
        color,
        i % 2 ? 0.92 : 1,
      );
    });
  }

  /** A pointed shape along the radius, half lit and half in shade. */
  spike(turn: number, from: number, to: number, width: number, color: Color) {
    const middle = from + (to - from) * 0.35;
    for (const side of [-1, 1])
      this.polygon(
        [
          polar(turn, from),
          polar(turn + (side * width) / middle / TURN, middle),
          polar(turn, to),
        ],
        color,
        side < 0 ? 1 : 0.7,
      );
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute(this.positions, 3),
    );
    geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    return geometry;
  }
}

const each = (count: number, draw: (turn: number, index: number) => void) => {
  for (let i = 0; i < count; i++) draw(i / count, i);
};

/** Nearly black, like ground that has been scorched. */
const BURNT = new Color("#0b0908");

const DRAWINGS: Record<CircleDesign | "fire", (shape: FlatShape) => void> = {
  arcane(shape) {
    shape.star(8, 3, 1.1, shape.dark);
    shape.burntRing(1.2, shape.mid);
    each(8, (turn) => shape.spike(turn, 0.86, 1.1, 0.08, shape.light));
  },
  blood(shape) {
    shape.jagged(9, 1.1, 0.8, shape.dark);
    shape.star(7, 3, 1.1, shape.mid);
    shape.burntRing(1.2, shape.mid);
  },
  nature(shape) {
    shape.burntRing(1.02, shape.dark);
    each(18, (turn, i) =>
      i % 2
        ? shape.spike(turn, 1, 1.36, 0.11, shape.mid)
        : shape.spike(turn, 1, 0.66, 0.1, i % 4 ? shape.mid : shape.light),
    );
  },
  holy(shape) {
    each(16, (turn, i) =>
      shape.spike(
        turn,
        1,
        i % 2 ? 1.2 : 1.42,
        0.11,
        i % 2 ? shape.dark : shape.mid,
      ),
    );
    shape.star(8, 2, 0.92, shape.dark);
    shape.burntRing(1, shape.light);
  },
  /** A hole in the ground with something turning inside. */
  void(shape) {
    shape.jagged(16, 1.2, 1.14, BURNT);
    for (const [index, radius] of [1, 0.78, 0.55, 0.32].entries())
      each(3, (turn, i) =>
        shape.ring(radius, 0.07, i % 2 ? shape.mid : shape.dark, {
          pieces: 4,
          from: turn + index * 0.13,
          to: turn + index * 0.13 + 0.16 + vary(i + index, 8) * 0.12,
        }),
      );
    shape.burntRing(1.2, shape.mid);
  },
  /** Molten ground, hottest in the middle. */
  fire(shape) {
    shape.jagged(13, 1.12, 1.02, shape.dark);
    shape.jagged(11, 0.86, 0.6, shape.mid);
    shape.jagged(7, 0.46, 0.26, shape.light);
    shape.burntRing(1.14, shape.mid);
  },
};
