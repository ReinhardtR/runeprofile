import type { SupporterBadge } from "./cosmetics.ts";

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

/** The badge as a grid of colors, one per pixel. */
export function drawBadge(badge: SupporterBadge): (string | undefined)[][] {
  const heart = HEART.map((row, y) =>
    [...row].map((pixel, x) => {
      // One half in each of the brand's colors.
      const shades = x < 6 ? INDIGO : GOLD;
      if (pixel === ".") return undefined;
      if (pixel === "o") return shades.outline;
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
export function badgeSvg(badge: SupporterBadge) {
  const rows = drawBadge(badge);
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
