import { z } from "zod";

// What supporters can pick for their profile. Players choose from these lists
// and never send their own content, so a profile can't show anything else.

export const BACKDROPS = {
  "arcane-circle": "Arcane circle",
  "blood-circle": "Blood circle",
  "nature-circle": "Nature circle",
  "holy-circle": "Holy circle",
  "void-circle": "Void circle",
  "ember-fire": "Embers",
  "frost-fire": "Frostfire",
  "cursed-fire": "Cursed fire",
  "shadow-fire": "Shadowflame",
} as const;

export const NAME_EFFECTS = {
  gold: "Gold",
  ember: "Ember",
  frost: "Frost",
  venom: "Venom",
  blood: "Blood",
  void: "Void",
  prismatic: "Prismatic",
} as const;

export const PANEL_THEMES = {
  royal: "Royal",
  molten: "Molten",
  arcane: "Arcane",
  overgrown: "Overgrown",
  bone: "Bone",
  void: "Void",
  blossom: "Blossom",
} as const;

export const SUPPORTER_BADGES = {
  supporter: "Supporter",
  "early-supporter": "Early supporter",
} as const;

export type Backdrop = keyof typeof BACKDROPS;
export type NameEffect = keyof typeof NAME_EFFECTS;
export type PanelTheme = keyof typeof PANEL_THEMES;
export type SupporterBadge = keyof typeof SUPPORTER_BADGES;

const pick = <T extends string>(options: Record<T, string>) =>
  z.enum(Object.keys(options) as [T, ...T[]]).optional();

/** What the player picks. The badge isn't picked, it follows from support. */
export const CosmeticsSchema = z.object({
  backdrop: pick(BACKDROPS),
  nameEffect: pick(NAME_EFFECTS),
  panelTheme: pick(PANEL_THEMES),
});
export type Cosmetics = z.infer<typeof CosmeticsSchema>;
