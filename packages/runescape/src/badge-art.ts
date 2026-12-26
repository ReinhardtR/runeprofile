import { SupporterBadge } from "./cosmetics";

// The hearts are drawn from one outline and colored by rule. "o" is the
// outline, "#" the inside and "w" the glint.
const HEART = [
  "..ooo...ooo..",
  ".o###o.o###o.",
  "o#ww##o#####o",
  "o#w#########o",
  "o###########o",
  "o###########o",
  ".o#########o.",
  "..o#######o..",
  "...o#####o...",
  "....o###o....",
  ".....o#o.....",
  "......o......",
];
const CROWN_LIFT = 3;
const CROWN = [
  "....o.o.o....",
  "...ogogogo...",
  "...ogggggo...",
  "...oGGGGGo...",
  "....ooooo....",
];

type Shades = { light: string; mid: string; dark: string; outline: string };
const INDIGO: Shades = {
  light: "#8f94ff",
  mid: "#5f63e6",
  dark: "#4144b0",
  outline: "#17132e",
};
const GOLD: Shades = {
  light: "#ffe27a",
  mid: "#f0b429",
  dark: "#b87812",
  outline: "#2b1a05",
};

type Heart = {
  /** Which brand color a pixel takes. */
  side: (x: number, y: number) => Shades;
  outline?: Shades;
  crown?: boolean;
};

export const HEART_DESIGNS = {
  split: { side: (x) => (x < 6 ? INDIGO : GOLD) },
  diagonal: { side: (x, y) => (x + y < 11 ? INDIGO : GOLD) },
  zigzag: {
    side: (x, y) =>
      x < 6 + [0, 0, 1, 2, 1, 0, -1, 0, 1, 0, 0, 0][y]! ? INDIGO : GOLD,
  },
  "gold-rim": { side: () => INDIGO, outline: GOLD },
  "gold-core": {
    side: (x, y) => (Math.abs(x - 6) + Math.abs(y - 5) < 4 ? GOLD : INDIGO),
  },
} satisfies Record<string, Heart>;
export type HeartDesign = keyof typeof HEART_DESIGNS;

/** The badge as a grid of colors, one per pixel. */
export function drawBadge(
  badge: SupporterBadge,
  design: HeartDesign = "split",
): (string | undefined)[][] {
  const { side, outline }: Heart = HEART_DESIGNS[design];
  const heart = HEART.map((row, y) =>
    [...row].map((pixel, x) => {
      const shades = side(x, y);
      if (pixel === ".") return undefined;
      if (pixel === "o") return outline ? outline.mid : shades.outline;
      if (pixel === "w") return "#ffffff";
      const isLit = y < 4 && (x < 5 || (x > 6 && x < 9));
      const isShaded = x + y > 13 || (x > 9 && y > 3);
      return isLit ? shades.light : isShaded ? shades.dark : shades.mid;
    }),
  );
  if (badge === "supporter") return heart;
  // The early supporters' heart wears the crown from the logo.
  const crown = CROWN.map((row) =>
    [...row].map(
      (pixel) => ({ o: GOLD.outline, g: GOLD.light, G: GOLD.dark })[pixel],
    ),
  );
  // Worn low, resting in the dip of the heart.
  const rows: typeof heart = [
    ...Array.from({ length: CROWN_LIFT }, () =>
      HEART[0]!.split("").map(() => undefined),
    ),
    ...heart,
  ];
  crown.forEach((row, y) =>
    row.forEach((color, x) => {
      if (color) rows[y]![x] = color;
    }),
  );
  return rows;
}

/** The badge as an SVG image. */
export function badgeSvg(badge: SupporterBadge, design?: HeartDesign) {
  const rows = drawBadge(badge, design);
  const pixels = rows.flatMap((row, y) =>
    row.map((color, x) =>
      color
        ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${color}"/>`
        : "",
    ),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${rows[0]!.length} ${rows.length}" shape-rendering="crispEdges">${pixels.join("")}</svg>`;
}

/**
 * The badge as an `<img>` for the image renderer. `heart` is its width. A crown
 * sticks out above the row instead of pushing the heart down.
 */
export function badgeHtml(badge: SupporterBadge, heart: number, style = "") {
  const rows = drawBadge(badge);
  const pixel = heart / rows[0]!.length;
  const height = Math.round(pixel * rows.length);
  const crown = Math.round(pixel * (rows.length - HEART.length));
  return `<img src="data:image/svg+xml;base64,${btoa(badgeSvg(badge))}" width="${Math.round(heart)}" height="${height}" style="margin-top: -${crown}px; ${style}" />`;
}
