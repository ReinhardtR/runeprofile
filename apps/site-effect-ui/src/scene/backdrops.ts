import type { Backdrop } from "@runeprofile/runescape";

export type CircleDesign = "arcane" | "blood" | "nature" | "holy" | "void";

/** Light, middle and dark. Kept as muted as the game's own colors. */
export type Colors = readonly [string, string, string];

type BackdropScene = {
  colors: Colors;
} & ({ kind: "circle"; design: CircleDesign } | { kind: "fire" });

export const BACKDROP_SCENES: Record<Backdrop, BackdropScene> = {
  "arcane-circle": {
    kind: "circle",
    design: "arcane",
    colors: ["#a9cdea", "#5a8fc4", "#34598c"],
  },
  "blood-circle": {
    kind: "circle",
    design: "blood",
    colors: ["#d98878", "#a8333a", "#6b1a24"],
  },
  "nature-circle": {
    kind: "circle",
    design: "nature",
    colors: ["#b4cf7e", "#6a9a48", "#3c6432"],
  },
  "holy-circle": {
    kind: "circle",
    design: "holy",
    colors: ["#efdf9c", "#c9a044", "#8a6726"],
  },
  "void-circle": {
    kind: "circle",
    design: "void",
    colors: ["#c9a8e6", "#8a5cbe", "#54358a"],
  },
  "ember-fire": { kind: "fire", colors: ["#f0c050", "#d9702a", "#8f3616"] },
  "frost-fire": { kind: "fire", colors: ["#c8e6f4", "#5fa3cc", "#2f5f96"] },
  "cursed-fire": { kind: "fire", colors: ["#cfe07a", "#6aa83e", "#2f6632"] },
  "shadow-fire": { kind: "fire", colors: ["#d9a4e6", "#8c4cbe", "#4a2478"] },
};
