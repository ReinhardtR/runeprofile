import { z } from "zod";

// What supporters can pick for their profile. Players choose from these lists
// and never send their own content, so a profile can't show anything else.

export const BACKDROPS = {
  mist: "Mist",
  embers: "Embers",
  "rune-circle": "Rune circle",
  "light-shaft": "Shaft of light",
  starfall: "Starfall",
  snowfall: "Snowfall",
} as const;

export const NAME_EFFECTS = {
  gold: "Gold",
  ember: "Ember",
  frost: "Frost",
  venom: "Venom",
  prismatic: "Prismatic",
  wave: "Wave",
} as const;

export const PANEL_TEXTURES = {
  oak: "Dark oak",
  marble: "Black marble",
  brick: "Dungeon brick",
  scales: "Dragon scales",
  damask: "Royal cloth",
} as const;

export const SUPPORTER_BADGES = {
  supporter: "Supporter",
  "early-supporter": "Early supporter",
} as const;

export type Backdrop = keyof typeof BACKDROPS;
export type NameEffect = keyof typeof NAME_EFFECTS;
export type PanelTexture = keyof typeof PANEL_TEXTURES;
export type SupporterBadge = keyof typeof SUPPORTER_BADGES;

const pick = <T extends string>(options: Record<T, string>) =>
  z.enum(Object.keys(options) as [T, ...T[]]).optional();

/** What the player picks. The badge isn't picked, it follows from support. */
export const CosmeticsSchema = z.object({
  backdrop: pick(BACKDROPS),
  nameEffect: pick(NAME_EFFECTS),
  panelTexture: pick(PANEL_TEXTURES),
});
export type Cosmetics = z.infer<typeof CosmeticsSchema>;
