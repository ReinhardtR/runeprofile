import { useFrame } from "@react-three/fiber";
import React from "react";
import {
  Box3,
  CanvasTexture,
  CircleGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";

import { Backdrop } from "@runeprofile/runescape";

import { BACKDROP_SCENES, CircleDesign } from "~/features/supporter/backdrops";

const FLOOR_RADIUS = 1.75;
/** Clear of the shadow, which lies on the same floor. */
const FLOOR_LIFT = 0.01;
const TURN_SPEED = 0.12;

/**
 * What a backdrop puts at the player's feet: a glowing circle or fire, with
 * sparks rising around them. Part of the 3D scene, so it's always under the
 * player whatever their size, and the sparks pass in front and behind.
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

  // Starts late, so the first frame already has sparks in the air.
  const time = React.useRef(20);
  useFrame((_, delta) => {
    if (isAnimating) time.current += Math.min(delta, 0.1);
    scene.update(time.current);
  });

  return (
    <>
      <primitive object={scene.floor} />
      <primitive object={scene.sparks} />
    </>
  );
}

function createScene(backdrop: Backdrop) {
  const scene = BACKDROP_SCENES[backdrop];
  const isFire = scene.kind === "fire";

  const texture = new CanvasTexture(
    drawFloor(scene.colors, isFire ? "fire" : scene.design),
  );
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const floor = new Mesh(
    new CircleGeometry(FLOOR_RADIUS, 48),
    new MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    }),
  );
  floor.position.y = FLOOR_LIFT;
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;

  const particles = isFire ? fireParticles() : circleParticles();
  const sparks = new InstancedMesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial(),
    particles.length,
  );
  sparks.frustumCulled = false;

  // Counted as a single point, so they don't move the player off center.
  floor.geometry.boundingBox = new Box3(new Vector3(), new Vector3());
  sparks.boundingBox = new Box3(new Vector3(), new Vector3());

  const [hot, warm, cold] = scene.colors.map((color) => new Color(color));
  const matrix = new Matrix4();
  const color = new Color();

  return {
    floor,
    sparks,
    update(time: number) {
      if (!isFire) floor.rotation.z = time * TURN_SPEED;
      particles.forEach((p, index) => {
        const age = (time / p.life + p.offset) % 1;
        const angle = p.angle + (isFire ? 0 : time * TURN_SPEED);
        const drift = Math.sin(time * 1.7 + p.offset * 40) * p.sway * age;
        // Shrinks away instead of fading, which keeps the sparks solid pixels.
        const size = p.size * Math.min(1, age * 8) * (1 - age) ** 0.7;
        matrix.makeScale(size, size * p.stretch, 1);
        matrix.setPosition(
          Math.cos(angle) * p.radius + drift,
          age * p.height + (size * p.stretch) / 2,
          Math.sin(angle) * p.radius,
        );
        sparks.setMatrixAt(index, matrix);
        color
          .copy(hot!)
          .lerp(warm!, Math.min(1, age * 2.5))
          .lerp(cold!, Math.max(0, age * 1.6 - 0.6));
        sparks.setColorAt(index, color);
      });
      sparks.instanceMatrix.needsUpdate = true;
      if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      sparks.geometry.dispose();
      (sparks.material as MeshBasicMaterial).dispose();
      sparks.dispose();
    },
  };
}

type Particle = {
  angle: number;
  radius: number;
  life: number;
  offset: number;
  size: number;
  stretch: number;
  height: number;
  sway: number;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

const FLAMES = 240;

/** Low flames in a ring, and embers that break off and fly up. */
const fireParticles = (): Particle[] => [
  ...Array.from({ length: FLAMES }, (_, i) => {
    const angle = (i / FLAMES) * Math.PI * 2;
    // Higher in some spots than others, so it reads as separate flames.
    const tongue = Math.abs(Math.sin(angle * 4.5));
    return {
      angle: angle + random(-0.04, 0.04),
      radius: random(1.2, 1.42),
      life: random(0.6, 1.1),
      offset: Math.random(),
      size: random(0.07, 0.12),
      stretch: random(1.2, 2),
      height: 0.18 + tongue * random(0.4, 0.95),
      sway: 0.08,
    };
  }),
  ...Array.from({ length: 34 }, () => ({
    angle: random(0, Math.PI * 2),
    radius: random(0.5, 1.6),
    life: random(2.4, 4.6),
    offset: Math.random(),
    size: random(0.05, 0.09),
    stretch: 1,
    height: random(2.5, 5),
    sway: 0.35,
  })),
];

/** A few motes that lift off the circle. */
const circleParticles = (): Particle[] =>
  Array.from({ length: 30 }, () => ({
    angle: random(0, Math.PI * 2),
    radius: random(1.1, 1.65),
    life: random(3, 6),
    offset: Math.random(),
    size: random(0.04, 0.08),
    stretch: 1,
    height: random(1.2, 3.6),
    sway: 0.12,
  }));

/* ---------- drawings, on a grid from -100 to 100 ---------- */

const TEXTURE_SIZE = 768;
const TURN = Math.PI * 2;

function drawFloor(
  [hot, warm, cold]: [string, string, string],
  design: CircleDesign | "fire",
) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(TEXTURE_SIZE / 200, TEXTURE_SIZE / 200);
  ctx.translate(100, 100);
  ctx.lineJoin = ctx.lineCap = "round";

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
  glow.addColorStop(0, `${warm}${design === "fire" ? "b0" : "55"}`);
  glow.addColorStop(0.7, `${cold}${design === "fire" ? "70" : "38"}`);
  glow.addColorStop(1, `${cold}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(-100, -100, 200, 200);

  // A wide soft pass for the light, then a thin bright one for the line.
  for (const [color, width, blur] of [
    [warm, 1.5, 26],
    [hot, 0.75, 8],
  ] as const) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.shadowColor = warm;
    ctx.shadowBlur = blur;
    DRAWINGS[design](new Pen(ctx, width));
  }
  return canvas;
}

type Point = [x: number, y: number];
const polar = (angle: number, radius: number): Point => [
  Math.cos(angle) * radius,
  Math.sin(angle) * radius,
];

class Pen {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    /** Line widths are multiples of this. */
    private readonly unit: number,
  ) {}

  line(points: Point[], width = 1, isClosed = false) {
    this.ctx.lineWidth = this.unit * width;
    this.ctx.beginPath();
    points.forEach(([x, y]) => this.ctx.lineTo(x, y));
    if (isClosed) this.ctx.closePath();
    this.ctx.stroke();
  }

  ring(radius: number, width = 1, from = 0, to = TURN) {
    this.ctx.lineWidth = this.unit * width;
    this.ctx.beginPath();
    this.ctx.arc(0, 0, radius, from, to);
    this.ctx.stroke();
  }

  /** A star that connects every `step`th of its points. */
  star(points: number, step: number, radius: number, width = 1) {
    this.ctx.lineWidth = this.unit * width;
    for (let start = 0; start < points; start++)
      this.line(
        [0, step].map((i) =>
          polar(((start + i) / points) * TURN - TURN / 4, radius),
        ),
        width,
      );
  }

  /** Repeats a drawing around the circle, with "up" pointing outward. */
  around(count: number, radius: number, draw: (index: number) => void) {
    for (let index = 0; index < count; index++) {
      this.ctx.save();
      this.ctx.rotate((index / count) * TURN);
      this.ctx.translate(0, -radius);
      draw(index);
      this.ctx.restore();
    }
  }

  curve(path: string, width = 1, isFilled = false) {
    this.ctx.lineWidth = this.unit * width;
    if (isFilled) this.ctx.fill(new Path2D(path));
    else this.ctx.stroke(new Path2D(path));
  }
}

const RUNES = [
  "M-3 5V-5L3 0-3 2",
  "M-3 5V-5M-3-2 3-5M-3 2 3-1",
  "M0 5V-5M-4-1 0-5 4-1",
  "M-3-5V5M3-5V5M-3-2 3 2",
  "M-3 5 3-5M-3-5 3 5",
  "M3-5-2 0 3 5",
];

const DRAWINGS: Record<CircleDesign | "fire", (pen: Pen) => void> = {
  arcane(pen) {
    pen.ring(92, 2);
    pen.ring(72, 1.4);
    pen.star(8, 2, 72, 1.3);
    pen.star(8, 3, 72, 0.7);
    pen.ring(28, 1.2);
    pen.around(16, 82, (i) => pen.curve(RUNES[i % RUNES.length]!, 1.6));
  },
  blood(pen) {
    pen.ring(78, 2.2);
    pen.ring(72, 0.9);
    pen.star(7, 3, 72, 1.4);
    pen.ring(20, 1.4);
    // Claws around the rim, and drops between them.
    pen.around(14, 78, (i) =>
      i % 2
        ? pen.curve("M0-14C3-9 4-7 4-5A4 4 0 0 1-4-5C-4-7-3-9 0-14Z", 1, true)
        : pen.curve("M-7 0C-5-7-2-12 3-18 2-10 4-5 7 0", 1.5),
    );
    pen.around(7, 46, () => pen.ring(4, 1.2));
  },
  nature(pen) {
    // Two vines that wind around each other.
    for (const phase of [0, Math.PI])
      pen.line(
        Array.from({ length: 181 }, (_, i) => {
          const angle = (i / 180) * TURN;
          return polar(angle, 76 + Math.sin(angle * 10 + phase) * 6);
        }),
        1.8,
      );
    pen.around(20, 76, (i) => {
      const side = i % 2 ? 1 : -1;
      pen.curve(
        `M0 ${side * 5}C7 ${side * 8} 9 ${side * 14} 5 ${side * 19}-3 ${side * 17}-5 ${side * 11} 0 ${side * 5}Z`,
        1.1,
        true,
      );
    });
    pen.ring(50, 1);
    pen.around(6, 0, () =>
      pen.curve("M0 0C-15-18-12-38 0-48 12-38 15-18 0 0Z", 1.5),
    );
    pen.around(6, 0, () => pen.curve("M0-10V-34", 0.9));
  },
  holy(pen) {
    pen.ring(62, 2);
    pen.ring(56, 0.9);
    pen.around(24, 62, (i) =>
      pen.curve(i % 2 ? "M-3-4 0-18 3-4" : "M-6-3 0-32 6-3Z", 1.4),
    );
    pen.around(4, 0, () => pen.curve("M-9-9 0-54 9-9", 1.6));
    pen.around(4, 0, () => pen.curve("M0-14V-44", 0.9));
    pen.ctx.save();
    pen.ctx.rotate(TURN / 8);
    pen.around(4, 0, () => pen.curve("M-6-10 0-36 6-10", 1.2));
    pen.ctx.restore();
    pen.ring(9, 1.4);
  },
  void(pen) {
    // Arms that curl into the middle, inside a broken ring.
    pen.around(6, 0, () =>
      pen.line(
        Array.from({ length: 40 }, (_, i) =>
          polar((i / 39) * 2.5, 12 + (i / 39) ** 1.3 * 56),
        ),
        1.9,
      ),
    );
    for (let i = 0; i < 6; i++) {
      const start = (i / 6) * TURN;
      pen.ring(78, 2.4, start, start + 0.72);
      pen.ring(90, 1.1, start + 0.45, start + 1.3);
    }
    pen.around(6, 78, () => pen.curve("M-5 0 0-8 5 0 0 8Z", 1, true));
    pen.ring(10, 1.6);
  },
  /** Cracks in the ground, glowing from below. */
  fire(pen) {
    for (let i = 0; i < 13; i++) {
      const base = (i / 13) * TURN;
      const wobble = (step: number) => Math.sin(i * 12.9 + step * 7.3) * 0.17;
      const reach = 52 + ((i * 37) % 26);
      const points = Array.from({ length: 6 }, (_, step) =>
        polar(base + wobble(step), 12 + (step / 5) * reach),
      );
      pen.line(points, 1.7);
      const [x, y] = points[3]!;
      const [dx, dy] = polar(base + (i % 2 ? 0.8 : -0.8), 17);
      pen.line(
        [
          [x, y],
          [x + dx, y + dy],
        ],
        1,
      );
    }
  },
};
