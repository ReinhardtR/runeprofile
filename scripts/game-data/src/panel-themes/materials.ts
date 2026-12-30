import type { PanelTheme } from "@runeprofile/runescape/cosmetics";

/**
 * What a theme is made of. The parts inside a panel share one dark material,
 * and the accent is kept for the few small things you can click.
 */
export interface Material {
  readonly stone: string;
  readonly metal: string;
  readonly accent: string;
  readonly texture?: "wood";
}

export const MATERIALS: Readonly<Record<PanelTheme, Material>> = {
  iron: { stone: "#1f1f20", metal: "#48484b", accent: "#909096" },
  timber: {
    stone: "#231e1a",
    metal: "#4c3e31",
    accent: "#a08e74",
    texture: "wood",
  },
  masonry: { stone: "#21211f", metal: "#4c4b45", accent: "#9b988c" },
  gilded: { stone: "#1e1e20", metal: "#3b3a3e", accent: "#b0904e" },
  rope: { stone: "#221f1b", metal: "#51483b", accent: "#a08e6e" },
  overgrown: { stone: "#1f211c", metal: "#414539", accent: "#83935f" },
  briar: { stone: "#201d1f", metal: "#463d41", accent: "#937f81" },
  blossom: {
    stone: "#231e1d",
    metal: "#4b3f39",
    accent: "#bd9b9f",
    texture: "wood",
  },
  bone: { stone: "#211e1b", metal: "#484239", accent: "#a89c7f" },
  basalt: { stone: "#201d1d", metal: "#403b3a", accent: "#a85c3e" },
  runestone: { stone: "#1d1f22", metal: "#41464c", accent: "#7f9bb0" },
};
