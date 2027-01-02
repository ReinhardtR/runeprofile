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
  iron: "Iron",
  timber: "Timber",
  masonry: "Masonry",
  gilded: "Gilded",
  rope: "Rope",
  overgrown: "Overgrown",
  briar: "Briar",
  blossom: "Blossom",
  bone: "Bone",
  basalt: "Basalt",
  runestone: "Runestone",
} as const;

export const SUPPORTER_BADGES = {
  supporter: "Supporter",
  "early-supporter": "Early supporter",
} as const;

export type Backdrop = keyof typeof BACKDROPS;
export type NameEffect = keyof typeof NAME_EFFECTS;
export type PanelTheme = keyof typeof PANEL_THEMES;
export type SupporterBadge = keyof typeof SUPPORTER_BADGES;

/** The Patreon tiers. Clan supporters get everything supporters do. */
export type SupportTier = "supporter" | "clan";

/** How many profiles one Patreon membership covers. */
export const MAX_PATREON_PROFILES = 2;
