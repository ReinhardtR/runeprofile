import type { CircleDesign, Colors } from "./backdrops.ts";

const TURN = Math.PI * 2;
const FLOOR_SIZE = 1024;
/** Smaller, since it is a blur anyway and blurring is slow. */
const HALO_SIZE = 256;

type Point = readonly [x: number, y: number];

const polar = (angle: number, radius: number): Point => [
  Math.cos(angle) * radius,
  Math.sin(angle) * radius,
];

/** A drawing on a grid from -100 to 100. */
const drawing = (
  size: number,
  draw: (context: CanvasRenderingContext2D) => void,
) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (context) {
    context.scale(size / 200, size / 200);
    context.translate(100, 100);
    context.lineJoin = context.lineCap = "round";
    draw(context);
  }
  return canvas;
};

/** Line widths are multiples of `unit`. */
const createPen = (context: CanvasRenderingContext2D, unit: number) => {
  const line = (points: ReadonlyArray<Point>, width = 1) => {
    context.lineWidth = unit * width;
    context.beginPath();
    points.forEach(([x, y]) => context.lineTo(x, y));
    context.stroke();
  };
  return {
    line,
    ring(radius: number, width = 1, from = 0, to = TURN) {
      context.lineWidth = unit * width;
      context.beginPath();
      context.arc(0, 0, radius, from, to);
      context.stroke();
    },
    /** A star that connects every `step`th of its points. */
    star(points: number, step: number, radius: number, width = 1) {
      const point = (index: number) =>
        polar((index / points) * TURN - TURN / 4, radius);
      for (let start = 0; start < points; start++)
        line([point(start), point(start + step)], width);
    },
    /** Repeats a drawing around the circle, with "up" pointing outward. */
    around(count: number, radius: number, draw: (index: number) => void) {
      for (let index = 0; index < count; index++) {
        context.save();
        context.rotate((index / count) * TURN);
        context.translate(0, -radius);
        draw(index);
        context.restore();
      }
    },
    curve(path: string, width = 1, isFilled = false) {
      context.lineWidth = unit * width;
      if (isFilled) context.fill(new Path2D(path));
      else context.stroke(new Path2D(path));
    },
  };
};

type Pen = ReturnType<typeof createPen>;

const RUNES = [
  "M-3 5V-5L3 0-3 2",
  "M-3 5V-5M-3-2 3-5M-3 2 3-1",
  "M0 5V-5M-4-1 0-5 4-1",
  "M-3-5V5M3-5V5M-3-2 3 2",
  "M-3 5 3-5M-3-5 3 5",
  "M3-5-2 0 3 5",
];

const CIRCLES: Record<CircleDesign, (pen: Pen) => void> = {
  arcane(pen) {
    pen.ring(92, 2);
    pen.ring(72, 1.4);
    pen.star(8, 2, 72, 1.3);
    pen.star(8, 3, 72, 0.7);
    pen.ring(28, 1.2);
    pen.around(16, 82, (i) => pen.curve(RUNES[i % RUNES.length] ?? "", 1.6));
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
    pen.around(8, 0, (i) => i % 2 && pen.curve("M-6-10 0-36 6-10", 1.2));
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

const fillRadial = (
  context: CanvasRenderingContext2D,
  stops: ReadonlyArray<readonly [offset: number, color: string]>,
) => {
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 100);
  stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
  context.fillStyle = gradient;
  context.fillRect(-100, -100, 200, 200);
};

/** A rune circle, or without a design the light of a fire on the ground. */
export const drawFloor = (
  [light, color, dark]: Colors,
  design?: CircleDesign,
) =>
  drawing(FLOOR_SIZE, (context) => {
    fillRadial(context, [
      [0, `${color}${design ? "30" : "90"}`],
      [0.6, `${dark}${design ? "28" : "58"}`],
      [1, `${dark}00`],
    ]);
    if (!design) return;

    context.strokeStyle = context.fillStyle = color;
    context.shadowColor = dark;
    context.shadowBlur = 14;
    CIRCLES[design](createPen(context, 1.15));
    // A lighter core, so the lines stay readable on the dark floor.
    context.shadowBlur = 0;
    context.globalAlpha = 0.45;
    context.strokeStyle = context.fillStyle = light;
    CIRCLES[design](createPen(context, 0.5));
  });

/** The same circle, but only the light that comes off its lines. */
export const drawHalo = ([, color]: Colors, design: CircleDesign) =>
  drawing(HALO_SIZE, (context) => {
    context.strokeStyle = context.fillStyle = context.shadowColor = color;
    // Wide and faint, then bright and close to the lines.
    for (const blur of [25, 12]) {
      context.shadowBlur = blur;
      CIRCLES[design](createPen(context, 1.8));
    }
  });

/** The light of a fire on the wall behind the player. */
export const drawFireGlow = ([, color, dark]: Colors) =>
  drawing(128, (context) =>
    fillRadial(context, [
      [0, `${color}60`],
      [0.5, `${dark}30`],
      [1, `${dark}00`],
    ]),
  );

/** The soft blob under a character's feet. */
export const drawShadow = () =>
  drawing(128, (context) =>
    fillRadial(context, [
      [0, "rgba(0, 0, 0, 0.4)"],
      [1, "rgba(0, 0, 0, 0)"],
    ]),
  );
