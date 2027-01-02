import type { PanelTheme } from "@runeprofile/runescape";

import {
  MID,
  type Relief,
  type Rgb,
  type Side,
  TURN,
  mix,
  rgb,
} from "./relief.ts";

// All our own drawings, never game art or another pack's. Details grow out of
// the corners and thin out along the sides, with bare stretches in between:
// anything evenly spaced reads as a pattern.

const ROUND = [1.6, 2.7, 3.3, 3.5, 3.3, 2.7, 1.6];
const FLAT = [1.5, 3, 3.2, 3.2, 3.2, 3, 1.5];

/** Slow changes in tone along each side, with a little grain. */
function grain(r: Relief, from: Rgb, to: Rgb, size: number) {
  const tones = r.sides.map((side) =>
    [0, 1, 2].map(() => r.dice.drift(side.length, size)),
  );
  return (t: number, d: number, side: Side) => {
    const tone = tones[side.index]?.[Math.floor(d / 3)]?.(t) ?? 0;
    return mix(from, to, tone * 0.85 + r.dice.next() * 0.15);
  };
}

/** Uneven positions along a side, clear of the corners. */
function scatter(r: Relief, side: Side, gap: [number, number], margin = 24) {
  const spots: number[] = [];
  let t = margin + r.dice.between(0, gap[1]);
  while (t < side.length - margin) {
    spots.push(t);
    t += r.dice.between(...gap);
  }
  return spots;
}

type Stem = {
  color: Rgb;
  radius: number;
  reach: number;
  /** How much of the side it covers, from its corner. */
  cover: number;
  fromEnd: boolean;
  onStep?: (step: {
    t: number;
    off: number;
    z: number;
    /** From 0 at the corner to 1 at the tip. */
    age: number;
  }) => void;
};

/** A stem that winds loosely around the bar, thinning towards its tip. */
function grow(r: Relief, side: Side, stem: Stem) {
  const length = (side.length - MID * 2) * stem.cover;
  const pace = r.dice.drift(length, 26);
  const width = r.dice.drift(length, 18);
  let angle = r.dice.between(0, TURN);
  for (let s = 0; s < length; s += 0.25) {
    // Some stretches run along the bar, others wrap around it.
    angle += (0.25 * TURN) / (24 + pace(s) * 60);
    const age = s / length;
    const near = Math.min(1, s / 9);
    const off = Math.sin(angle) * stem.reach * (0.65 + width(s) * 0.45) * near;
    const z = 1.2 + Math.cos(angle) * 4.2 * near + (1 - near) * 2.5;
    const t = stem.fromEnd ? side.length - 1 - MID - s : MID + s;
    if (z < -0.4) continue;
    r.ball(side.at(t, off), z, stem.radius * (1 - age * 0.45), stem.color);
    stem.onStep?.({ t, off, z, age });
  }
}

/** The two sides that meet in a corner, and whether it's at their far end. */
function fromCorner(r: Relief, corner: number) {
  const [top, right, bottom, left] = r.sides;
  return [
    { side: corner < 2 ? top : bottom, fromEnd: corner === 1 || corner === 2 },
    { side: corner === 0 || corner === 3 ? left : right, fromEnd: corner > 1 },
  ];
}

const C = {
  bark: rgb("#3d3a34"),
  barkDark: rgb("#2f2d28"),
  vine: rgb("#4c5638"),
  vineOld: rgb("#5b5540"),
  iron: rgb("#48484b"),
  ironDark: rgb("#3c3c3f"),
  ironLight: rgb("#7b7b80"),
  gold: rgb("#a98a4a"),
  goldDull: rgb("#57482b"),
  black: rgb("#0f0d0c"),
};

const LEAVES: readonly [Rgb, ...Rgb[]] = [
  rgb("#66774a"),
  rgb("#55663f"),
  rgb("#5d6a48"),
  rgb("#71803f"),
];

function flower(r: Relief, [x, y]: [number, number], z: number, size: number) {
  const tilt = r.dice.between(0, TURN);
  const petal = mix(rgb("#b89a9c"), rgb("#a07f83"), r.dice.next());
  for (let n = 0; n < 5; n++) {
    const a = (n / 5) * TURN + tilt;
    r.ball(
      [x + Math.cos(a) * size, y + Math.sin(a) * size],
      z,
      size * 0.78,
      petal,
    );
  }
  r.ball([x, y], z + 1.2, size * 0.55, rgb("#a8894f"));
}

const RUNES: [string[], ...string[][]] = [
  ["#.#", "##.", "#.#"],
  [".#.", "###", "#.."],
  ["##.", ".#.", ".##"],
  ["#..", "###", "..#"],
  ["###", ".#.", "#.#"],
];

/** The rest of a theme is in scripts/ts-scripts/draw-panel-themes.ts. */
export const PANEL_FRAMES: Record<PanelTheme, (r: Relief) => void> = {
  // Two dark rails with a groove. Worn smooth, bolted at the corners.
  iron(r) {
    r.bar([2, 3.4, 2.2, 1.6, 2.2, 3.4, 2], grain(r, C.iron, C.ironDark, 34));
    for (const { x, y } of r.corners) {
      r.ball([x, y], 0.5, 5.4, C.iron);
      r.ball([x, y], 4.4, 2.3, C.ironLight);
    }
  },

  // Long dark planks, held together by iron at the corners.
  timber(r) {
    const wood = grain(r, rgb("#483a2d"), rgb("#2e251d"), 22);
    const joints = r.sides.map((side) =>
      scatter(r, side, [90, 190], 50).map(Math.round),
    );
    r.bar(FLAT, (t, d, side) =>
      joints[side.index]?.includes(t) ? C.black : wood(t, d, side),
    );
    for (const side of r.sides) {
      for (const t of scatter(r, side, [70, 200], 34))
        for (let a = 0; a < TURN; a += 0.4)
          r.mark(
            side.at(t + Math.cos(a) * 2.2, Math.sin(a) * 1.3),
            3.3,
            rgb("#1e1712"),
          );
      for (const isEnd of [false, true])
        for (let s = MID - 4; s < 20; s++)
          for (let off = -4; off <= 4; off++) {
            const edge = Math.abs(off) === 4 || s > 18.5;
            r.put(
              side.at(isEnd ? side.length - 1 - s : s, off),
              edge ? 3 : 3.8,
              0,
              0,
              1,
              C.iron,
            );
          }
      for (const t of [16, side.length - 17])
        r.ball(side.at(t, 0), 3.4, 1.6, C.ironLight);
    }
    for (const { x, y } of r.corners) r.ball([x, y], 3.4, 1.9, C.ironLight);
  },

  // Cut stone. No two blocks are the same length or shade.
  masonry(r) {
    const [stone, pale] = [rgb("#45443f"), rgb("#55534c")];
    const rough = grain(r, rgb("#ffffff"), rgb("#d8d8d8"), 9);
    const blocks = r.sides.map((side) => {
      const starts = scatter(r, side, [30, 85], 14).map(Math.round);
      const tones = [...starts, 0].map(() => mix(stone, pale, r.dice.next()));
      return { starts, tones };
    });
    r.bar(FLAT, (t, d, side) => {
      const { starts, tones } = blocks[side.index] ?? { starts: [], tones: [] };
      if (starts.includes(t)) return C.black;
      const tone = tones[starts.filter((start) => start < t).length] ?? stone;
      const wear = rough(t, d, side)[0] / 255;
      return [tone[0] * wear, tone[1] * wear, tone[2] * wear];
    });
    // A few chipped edges.
    for (const side of r.sides)
      for (const t of scatter(r, side, [50, 150]))
        for (let s = 0; s < r.dice.between(3, 6); s++)
          r.mark(side.at(t + s, 3 - (s % 2)), 3.4, rgb("#1b1a18"));
    for (const { x, y } of r.corners)
      for (let dy = -5; dy <= 5; dy++)
        for (let dx = -5; dx <= 5; dx++) {
          const d = 5 - Math.max(Math.abs(dx), Math.abs(dy));
          const lean = d < 1 ? 0.75 : d === 3 ? -0.6 : 0;
          const isX = Math.abs(dx) > Math.abs(dy);
          r.put(
            [x + dx, y + dy],
            [3.4, 4.8, 5, 4, 4, 4][d] ?? 4,
            isX ? Math.sign(dx) * lean : 0,
            isX ? 0 : Math.sign(dy) * lean,
            0.75,
            mix(pale, stone, r.dice.next() * 0.5),
          );
        }
  },

  // Black, with gold leaf only at the corners. The rest wore off long ago.
  gilded(r) {
    const reach = r.sides.map(() => ({
      start: r.dice.between(20, 34),
      end: r.dice.between(20, 34),
    }));
    const dark = grain(r, rgb("#2e2d30"), rgb("#262527"), 40);
    r.bar([2, 3, 2.4, 1.8, 2, 3.2, 2], (t, d, side) => {
      if (d !== 5) return dark(t, d, side);
      const { start, end } = reach[side.index] ?? { start: 20, end: 20 };
      const left = Math.max(1 - t / start, 1 - (side.length - 1 - t) / end);
      return left > 0
        ? mix(
            dark(t, d, side),
            mix(C.goldDull, C.gold, Math.min(1, left * 1.4)),
            Math.min(1, left * 4),
          )
        : dark(t, d, side);
    });
    for (const { x, y } of r.corners) {
      r.ball([x, y], 0.6, 5, rgb("#343336"));
      r.ball([x, y], 4, 2.4, C.gold);
    }
  },

  // Old rope, with a knot or a loose strand here and there.
  rope(r) {
    const [light, dark] = [rgb("#62574a"), rgb("#574d40")];
    r.bar([0.4, 0.5, 0.6, 0.6, 0.6, 0.5, 0.4], () => rgb("#1f1b18"));
    for (const side of r.sides) {
      const tone = r.dice.drift(side.length, 30);
      const pace = r.dice.drift(side.length, 40);
      for (const [phase, color] of [
        [0, light],
        [Math.PI, dark],
      ] as const) {
        let angle = phase;
        for (let t = MID; t <= side.length - 1 - MID; t += 0.2) {
          angle += (0.2 * TURN) / (20 + pace(t) * 10);
          r.ball(
            side.at(t, Math.sin(angle) * 1.6),
            2.2 + Math.cos(angle) * 1.6,
            1.9,
            mix(color, rgb("#4f4537"), tone(t) * 0.7),
          );
        }
      }
      for (const t of scatter(r, side, [110, 260], 40)) {
        for (let a = 0; a < TURN * 1.6; a += 0.08)
          r.ball(
            side.at(t + Math.cos(a) * 2.6, Math.sin(a * 0.7) * 3.2),
            5.2 + Math.sin(a),
            1.7,
            light,
          );
        const way = r.dice.pick([-1, 1]);
        for (let s = 0; s < 6; s += 0.25)
          r.ball(
            side.at(t + 3 + s, way * (3 + Math.sin(s * 0.6) * 1.6)),
            3.2 - s * 0.2,
            0.9,
            dark,
          );
      }
    }
    for (const { x, y } of r.corners) {
      const turn = r.dice.between(0, TURN);
      for (let a = 0; a < TURN * 2; a += 0.08)
        r.ball(
          [x + Math.cos(a + turn) * 3.2, y + Math.sin(a * 1.5 + turn) * 3.2],
          4 + Math.sin(a * 2.5) * 1.2,
          2,
          a < TURN ? light : dark,
        );
    }
  },

  // Vines that took hold in two corners and are working their way around.
  overgrown(r) {
    r.bar(ROUND, grain(r, C.bark, C.barkDark, 24));
    r.corners.forEach(({ x, y }, corner) => {
      const isRoot = corner % 2 === 0;
      for (const { side, fromEnd } of fromCorner(r, corner))
        for (const isOld of isRoot ? [r.dice.chance(0.3)] : [false]) {
          let next = r.dice.between(3, 8);
          let travelled = 0;
          grow(r, side, {
            fromEnd,
            color: isOld ? C.vineOld : C.vine,
            radius: isOld ? 1.1 : 1.4,
            reach: 4,
            cover: isRoot
              ? r.dice.between(0.2, 0.45)
              : r.dice.between(0.04, 0.1),
            onStep({ t, off, z, age }) {
              travelled += 0.25;
              if (travelled < next) return;
              travelled = 0;
              // Thick near the root, hardly any towards the tip.
              next = r.dice.between(7, 14) + age * r.dice.between(12, 46);
              r.leaf(
                side.at(t, off),
                z + 2.4,
                r.dice.between(0, TURN),
                r.dice.between(3.6, 6),
                r.dice.between(1.4, 2.1),
                r.dice.pick(LEAVES),
              );
            },
          });
        }
      const count = isRoot ? 5 : 2;
      const turn = r.dice.between(0, TURN);
      for (let n = 0; n < count; n++)
        r.leaf(
          [x + r.dice.between(-2, 2), y + r.dice.between(-2, 2)],
          7 + n * 0.3,
          turn + (n / count) * TURN + r.dice.between(-0.4, 0.4),
          r.dice.between(4, 6.5),
          r.dice.between(2, 2.8),
          r.dice.pick(LEAVES),
        );
    });
  },

  // Dark thorny stems, thickest where they root.
  briar(r) {
    r.bar(
      [1.2, 2, 2.4, 2.5, 2.4, 2, 1.2],
      grain(r, rgb("#2a272a"), rgb("#201e20"), 26),
    );
    const thorn = rgb("#655857");
    r.corners.forEach(({ x, y }, corner) => {
      const isRoot = corner % 2 === 1;
      for (const { side, fromEnd } of fromCorner(r, corner))
        for (const color of isRoot ? [rgb("#4b4145")] : [rgb("#3d3639")]) {
          let next = 6;
          let travelled = 0;
          grow(r, side, {
            fromEnd,
            color,
            radius: 1.5,
            reach: 3.4,
            cover: isRoot
              ? r.dice.between(0.2, 0.45)
              : r.dice.between(0.04, 0.1),
            onStep({ t, off, z, age }) {
              travelled += 0.25;
              if (travelled < next) return;
              travelled = 0;
              next = r.dice.between(14, 26) + age * r.dice.between(8, 34);
              const way = off < 0 ? -1 : 1;
              const lean = r.dice.between(-0.7, 0.7);
              for (let k = 0; k < 3.6; k += 0.25)
                r.ball(
                  side.at(t + k * lean, off + way * k),
                  z + 1 - k * 0.3,
                  1.25 - k * 0.2,
                  thorn,
                );
            },
          });
        }
      const turn = r.dice.between(0, TURN);
      for (let a = 0; a < (isRoot ? 7 : 4); a += 0.06)
        r.ball(
          [
            x + Math.cos(a + turn) * (1 + a * 0.45),
            y + Math.sin(a + turn) * (1 + a * 0.45),
          ],
          6.5 - a * 0.25,
          1.4,
          rgb("#4f4549"),
        );
    });
  },

  // A bare branch, in flower at two of its corners.
  blossom(r) {
    r.bar(ROUND, grain(r, rgb("#40352f"), rgb("#2d2521"), 28));
    r.corners.forEach(({ x, y, sx, sy }, corner) => {
      const isRoot = corner % 2 === 0;
      for (const { side, fromEnd } of fromCorner(r, corner)) {
        let next = r.dice.between(8, 14);
        let travelled = 0;
        grow(r, side, {
          fromEnd,
          color: rgb("#574840"),
          radius: 1.3,
          reach: 4,
          cover: isRoot
            ? r.dice.between(0.35, 0.6)
            : r.dice.between(0.06, 0.15),
          onStep({ t, off, z, age }) {
            travelled += 0.25;
            if (travelled < next) return;
            travelled = 0;
            next = r.dice.between(14, 24) + age * r.dice.between(24, 70);
            if (r.dice.chance(0.4 - age * 0.4))
              flower(r, side.at(t, off), z + 1.5, r.dice.between(1.9, 2.6));
            else r.ball(side.at(t, off), z + 1.5, 1.6, rgb("#8f7477"));
          },
        });
      }
      if (!isRoot) return r.ball([x, y], 4.5, 2, rgb("#8f7477"));
      flower(r, [x, y], 6, 3);
      flower(
        r,
        [x + sx * r.dice.between(7, 10), y + r.dice.between(-1, 2)],
        5,
        2.4,
      );
      if (r.dice.chance(0.35))
        flower(
          r,
          [x + r.dice.between(-1, 1), y + sy * r.dice.between(8, 11)],
          5,
          2,
        );
    });
  },

  // A skull in each top corner and a few old bones wedged in the frame.
  bone(r) {
    r.bar(ROUND, grain(r, rgb("#36312b"), rgb("#28241f"), 26));
    const [pale, dull] = [rgb("#81775f"), rgb("#6b624e")];
    for (const side of r.sides)
      for (const t of scatter(r, side, [70, 190], 38)) {
        const half = r.dice.between(7, 11);
        const tilt = r.dice.between(-0.22, 0.22);
        const color = mix(pale, dull, r.dice.next());
        for (let s = -half; s <= half; s += 0.25)
          r.ball(
            side.at(t + s, s * tilt),
            3.4,
            1.3 + (Math.abs(s) / half) ** 3 * 0.6,
            color,
          );
        for (const s of [-half, half])
          for (const off of [-1.6, 1.6])
            r.ball(side.at(t + s, s * tilt + off), 3.6, 1.9, color);
      }
    r.corners.forEach(({ x, y }, corner) => {
      if (corner > 1) return r.ball([x, y], 2, 4.6, rgb("#3a352e"));
      r.ball([x, y - 0.8], 3.5, 5.6, rgb("#8b8067"));
      for (let dx = -2.6; dx <= 2.6; dx += 0.4)
        r.ball([x + dx, y + 4.4], 4.6, 1.9, rgb("#7d735b"));
      for (const eye of [-2, 2])
        for (let py = 0; py < 3; py++)
          for (let px = -1; px <= 1; px++)
            if (py > 0 || px !== Math.sign(eye))
              r.mark([x + eye + px * 0.9, y + py], 12, C.black);
      r.mark([x, y + 3], 12, C.black);
      for (const dx of [-2, 0, 2]) r.mark([x + dx, y + 6], 12, C.black);
    });
  },

  // Split basalt. Something still glows at the bottom of a few cracks.
  basalt(r) {
    r.bar(FLAT, grain(r, rgb("#3a3635"), rgb("#292625"), 12));
    for (const side of r.sides)
      for (const start of scatter(r, side, [34, 120], 26)) {
        const isHot = r.dice.chance(0.3);
        const lean = r.dice.between(-1.4, 1.4);
        const wobble = r.dice.between(0, TURN);
        const reach = r.dice.pick([2, 3, 3]);
        for (let off = -3; off <= reach; off += 0.5) {
          const t = start + off * lean + Math.sin(off * 1.6 + wobble);
          const isDeep = Math.abs(off) < 2;
          r.mark(
            side.at(t, off),
            3.4,
            isHot && isDeep ? rgb("#94492a") : C.black,
          );
        }
      }
    for (const { x, y } of r.corners)
      for (let n = 0; n < 4; n++)
        r.ball(
          [x + r.dice.between(-2.5, 2.5), y + r.dice.between(-2.5, 2.5)],
          2.4,
          r.dice.between(3, 4.8),
          mix(rgb("#403b3a"), rgb("#322e2d"), r.dice.next()),
        );
  },

  // Slate with a line of runes cut in here and there. A few still hold power.
  runestone(r) {
    r.bar(
      [1.5, 3.2, 3, 3, 3, 3.2, 1.5],
      grain(r, rgb("#3b3e42"), rgb("#2e3135"), 24),
    );
    for (const side of r.sides)
      for (const start of scatter(r, side, [60, 170], 26)) {
        const count = Math.floor(r.dice.between(2, 6));
        const lit = r.dice.chance(0.45)
          ? Math.floor(r.dice.between(0, count))
          : -1;
        for (let n = 0; n < count; n++) {
          const t = Math.round(start) + n * 6;
          if (t > side.length - 24) break;
          r.dice.pick(RUNES).forEach((row, ry) =>
            Array.from(row).forEach((c, rx) => {
              if (c === "#")
                r.mark(
                  side.at(t + rx, ry - 1),
                  3.4,
                  n === lit ? rgb("#7f9bb0") : rgb("#15171a"),
                );
            }),
          );
        }
      }
    for (const { x, y } of r.corners) {
      r.ball([x, y], 0.8, 5.6, rgb("#3f4247"));
      r.ball([x, y], 4.8, 2.4, rgb("#5f7381"));
    }
  },
};
