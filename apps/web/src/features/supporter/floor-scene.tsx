import { useFrame } from "@react-three/fiber";
import React from "react";
import {
  BufferAttribute,
  CanvasTexture,
  CircleGeometry,
  Color,
  CustomBlending,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  SRGBColorSpace,
  SrcAlphaFactor,
} from "three";

import { Backdrop } from "@runeprofile/runescape";

import { BACKDROP_SCENES, CircleDesign } from "~/features/supporter/backdrops";

const FLOOR_RADIUS = 2.6;
/** Just above the ground, under the player's soles. */
const FLOOR_LIFT = 0.01;
/**
 * A profile's camera is so close that the front of the circle would fall off
 * the card, so there it is drawn as if seen from lower down.
 */
const CLOSE_UP_DEPTH = 0.45;
const TURN = Math.PI * 2;
const LIGHT_SPEED = 0.5;
/** One breath of the glow takes about three seconds. */
const BREATH_SPEED = TURN / 3;

/**
 * What a backdrop puts at the player's feet: a rune circle, or the glow of
 * a fire with embers drifting up. Part of the 3D scene, so it's always under the
 * player whatever their size, and the sparks pass in front and behind.
 */
export function FloorScene({
  backdrop,
  isAnimating,
  turnRef,
  isWide,
}: {
  backdrop: Backdrop;
  isAnimating: boolean;
  /** How far the player is turned. The circle turns along with them. */
  turnRef: React.RefObject<number>;
  /** Whether there is room for all of it. */
  isWide: boolean;
}) {
  const scene = React.useMemo(() => createScene(backdrop), [backdrop]);
  React.useEffect(() => () => scene.dispose(), [scene]);

  // Starts late, so the first frame already has sparks in the air.
  const time = React.useRef(20);
  useFrame((_, delta) => {
    if (isAnimating) time.current += Math.min(delta, 0.1);
    scene.update(time.current, turnRef.current);
  });

  return (
    <>
      <group scale-z={isWide ? 1 : CLOSE_UP_DEPTH}>
        <primitive object={scene.floor} />
        {!scene.glow && <primitive object={scene.sparks} />}
      </group>
      {scene.glow && (
        <>
          <primitive object={scene.glow} />
          <primitive object={scene.sparks} />
        </>
      )}
    </>
  );
}

function createScene(backdrop: Backdrop) {
  const scene = BACKDROP_SCENES[backdrop];
  const isFire = scene.kind === "fire";

  const floor = new Mesh(
    new CircleGeometry(FLOOR_RADIUS, 48),
    createFloorMaterial(
      drawFloor(scene.colors, isFire ? undefined : scene.design),
    ),
  );
  floor.material.vertexColors = true;
  floor.position.y = FLOOR_LIFT;
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  const light = lightFloor(floor.geometry);

  /** Shines from the lines of a circle, and turns along with them. */
  const halo = isFire
    ? undefined
    : new Mesh(
        new CircleGeometry(FLOOR_RADIUS, 48),
        createFloorMaterial(drawHalo(scene.colors, scene.design)),
      );
  if (halo) {
    halo.renderOrder = -1.5;
    floor.add(halo);
  }

  const glow = isFire ? createGlow(scene.colors) : undefined;

  const particles = isFire ? fireParticles() : circleParticles();
  const sparks = new InstancedMesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial(),
    particles.length,
  );
  sparks.frustumCulled = false;

  const [hot, warm, cold] = scene.colors.map((color) => new Color(color));
  const matrix = new Matrix4();
  const color = new Color();

  return {
    floor,
    glow,
    sparks,
    update(time: number, turn: number) {
      if (glow)
        glow.material.opacity =
          0.85 + Math.sin(time * 2) * 0.08 + Math.sin(time * 5.3) * 0.07;
      floor.rotation.z = turn;
      if (halo) {
        const breath = 0.5 + Math.sin(time * BREATH_SPEED) / 2;
        light(time, turn, 0.85 + breath * 0.4);
        halo.material.opacity = 0.15 + breath * 0.85;
      }
      particles.forEach((p, index) => {
        const age = (time / p.life + p.offset) % 1;
        const drift = Math.sin(time * 1.7 + p.offset * 40) * p.sway * age;
        // Shrinks away instead of fading, which keeps the sparks solid pixels.
        const size = p.size * Math.min(1, age * 8) * (1 - age) ** 0.7;
        matrix.makeScale(size, size * p.stretch, 1);
        matrix.setPosition(
          Math.cos(p.angle) * p.radius + drift,
          p.from + age * p.height + (size * p.stretch) / 2,
          Math.sin(p.angle) * p.radius,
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
      halo?.material.map?.dispose();
      halo?.material.dispose();
      halo?.geometry.dispose();
      glow?.material.map?.dispose();
      glow?.material.dispose();
      glow?.geometry.dispose();
      floor.material.map?.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      sparks.geometry.dispose();
      (sparks.material as MeshBasicMaterial).dispose();
      sparks.dispose();
    },
  };
}

/**
 * Blended by hand instead of marked transparent. That way it's drawn before the
 * player, who then covers it even where their feet are lower.
 */
function createFloorMaterial(drawing: HTMLCanvasElement) {
  const map = new CanvasTexture(drawing);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new MeshBasicMaterial({
    map,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
}

/**
 * Lets a soft light travel around the circle, at its own steady pace whichever
 * way the circle is turned.
 */
function lightFloor(geometry: CircleGeometry) {
  const position = geometry.getAttribute("position");
  const colors = new BufferAttribute(
    new Float32Array(position.count * 3).fill(1),
    3,
  );
  geometry.setAttribute("color", colors);
  return (time: number, turn: number, strength: number) => {
    for (let i = 0; i < position.count; i++) {
      const [x, y] = [position.getX(i), position.getY(i)];
      const angle = Math.atan2(y, x) + turn + time * LIGHT_SPEED;
      const isCenter = x === 0 && y === 0;
      const near = isCenter ? 0.2 : (0.5 + Math.cos(angle) / 2) ** 3;
      const light = (0.72 + near * 0.6) * strength;
      colors.setXYZ(i, light, light, light);
    }
    colors.needsUpdate = true;
  };
}

type Particle = {
  angle: number;
  radius: number;
  life: number;
  offset: number;
  size: number;
  stretch: number;
  from: number;
  height: number;
  sway: number;
};

const random = (min: number, max: number) => min + Math.random() * (max - min);

/** Embers that drift up past the player, in front of them and behind. */
const fireParticles = (): Particle[] =>
  Array.from({ length: 60 }, () => ({
    angle: random(0, TURN),
    radius: random(0.4, 2.6),
    life: random(4, 9),
    offset: Math.random(),
    size: random(0.04, 0.1),
    stretch: 1,
    // From below the edge of the card.
    from: -1.2,
    height: random(3, 6.5),
    sway: 0.45,
  }));

/** A few motes that lift off the circle. */
const circleParticles = (): Particle[] =>
  Array.from({ length: 40 }, () => ({
    angle: random(0, TURN),
    radius: random(1.2, 2.5),
    life: random(4, 8),
    offset: Math.random(),
    size: random(0.04, 0.08),
    stretch: 1,
    from: 0,
    height: random(2, 5.2),
    sway: 0.12,
  }));

/* ---------- drawings, on a grid from -100 to 100 ---------- */

const TEXTURE_SIZE = 1024;
/** Smaller, since it is a blur anyway and blurring is slow. */
const HALO_SIZE = 256;

function createDrawing(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(size / 200, size / 200);
  ctx.translate(100, 100);
  ctx.lineJoin = ctx.lineCap = "round";
  return { canvas, ctx };
}

/** The same circle, but only the light that comes off its lines. */
function drawHalo([, color]: [string, string, string], design: CircleDesign) {
  const { canvas, ctx } = createDrawing(HALO_SIZE);
  ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = color;
  // Wide and faint, then bright and close to the lines.
  for (const blur of [25, 12]) {
    ctx.shadowBlur = blur;
    DRAWINGS[design](new Pen(ctx, 1.8));
  }
  return canvas;
}

function drawFloor(
  [light, color, dark]: [string, string, string],
  design?: CircleDesign,
) {
  const { canvas, ctx } = createDrawing(TEXTURE_SIZE);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
  glow.addColorStop(0, `${color}${design ? "30" : "90"}`);
  glow.addColorStop(0.6, `${dark}${design ? "28" : "58"}`);
  glow.addColorStop(1, `${dark}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(-100, -100, 200, 200);
  if (!design) return canvas;

  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.shadowColor = dark;
  ctx.shadowBlur = 14;
  DRAWINGS[design](new Pen(ctx, 1.15));
  // A lighter core, so the lines stay readable on the dark floor.
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = ctx.fillStyle = light;
  DRAWINGS[design](new Pen(ctx, 0.5));
  return canvas;
}

/** The light of a fire on the wall behind the player. */
function createGlow([, color, dark]: [string, string, string]) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, `${color}60`);
  gradient.addColorStop(0.5, `${dark}30`);
  gradient.addColorStop(1, `${dark}00`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;

  const glow = new Mesh(
    new PlaneGeometry(10, 6),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  glow.position.z = -2.6;
  glow.renderOrder = -2;
  return glow;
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

const DRAWINGS: Record<CircleDesign, (pen: Pen) => void> = {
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
};
