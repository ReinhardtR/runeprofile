import { Backdrop } from "@runeprofile/runescape";

export type CircleDesign = "arcane" | "blood" | "nature" | "holy" | "void";

type BackdropScene = {
  /** From the hottest or brightest to the darkest. */
  colors: [string, string, string];
} & ({ kind: "circle"; design: CircleDesign } | { kind: "fire" });

export const BACKDROP_SCENES: Record<Backdrop, BackdropScene> = {
  "arcane-circle": {
    kind: "circle",
    design: "arcane",
    colors: ["#d4ecff", "#6fb0f5", "#2f66c0"],
  },
  "blood-circle": {
    kind: "circle",
    design: "blood",
    colors: ["#ffc0b0", "#f0414a", "#a3122a"],
  },
  "nature-circle": {
    kind: "circle",
    design: "nature",
    colors: ["#e4ffb8", "#86d35a", "#3a8a3a"],
  },
  "holy-circle": {
    kind: "circle",
    design: "holy",
    colors: ["#fffbe0", "#ffd35c", "#c98a1c"],
  },
  "void-circle": {
    kind: "circle",
    design: "void",
    colors: ["#f0dcff", "#b06cff", "#6430c8"],
  },
  "ember-fire": { kind: "fire", colors: ["#ffe08a", "#ff8a24", "#c23a0c"] },
  "frost-fire": { kind: "fire", colors: ["#f0fbff", "#6cc8ff", "#2468d8"] },
  "cursed-fire": { kind: "fire", colors: ["#eaffb0", "#6fdc4a", "#1f8a3c"] },
  "shadow-fire": { kind: "fire", colors: ["#ffd0ff", "#b45cff", "#5a22b8"] },
};

/** The light a backdrop throws on the wall behind the player. */
export function backdropGlow(backdrop: Backdrop) {
  const [, color, dark] = BACKDROP_SCENES[backdrop].colors;
  return `radial-gradient(ellipse 85% 48% at 50% 92%, ${color}40, ${dark}1f 55%, transparent 100%)`;
}
