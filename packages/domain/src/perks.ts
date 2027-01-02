import { Effect, Schema, SchemaGetter, Struct } from "effect";

import {
  BACKDROPS,
  NAME_EFFECTS,
  PANEL_THEMES,
} from "@runeprofile/runescape/cosmetics";

const Backdrop = Schema.Literals(Struct.keys(BACKDROPS));
const NameEffect = Schema.Literals(Struct.keys(NAME_EFFECTS));
const PanelTheme = Schema.Literals(Struct.keys(PANEL_THEMES));

export const Cosmetics = Schema.Struct({
  backdrop: Schema.optionalKey(Backdrop),
  nameEffect: Schema.optionalKey(NameEffect),
  panelTheme: Schema.optionalKey(PanelTheme),
});
export interface Cosmetics extends Schema.Schema.Type<typeof Cosmetics> {}

const none = () => Effect.succeedNone;

/** As saved. A choice that no longer exists counts as none. */
export const StoredCosmetics = Schema.Struct({
  backdrop: Cosmetics.fields.backdrop.pipe(Schema.catchDecoding(none)),
  nameEffect: Cosmetics.fields.nameEffect.pipe(Schema.catchDecoding(none)),
  panelTheme: Cosmetics.fields.panelTheme.pipe(Schema.catchDecoding(none)),
});

export const SupportTier = Schema.Literals(["supporter", "clan"]);
export type SupportTier = typeof SupportTier.Type;

export const Badge = Schema.Literals(["supporter", "early-supporter"]);
export type Badge = typeof Badge.Type;

/** The perks that show next to a name in a list. */
export const NamePerks = Schema.Struct({
  badge: Badge,
  nameEffect: Cosmetics.fields.nameEffect,
});
export interface NamePerks extends Schema.Schema.Type<typeof NamePerks> {}

/** Where the player's model shows too, with what is at their feet. */
export const ModelPerks = Schema.Struct({
  ...NamePerks.fields,
  backdrop: Cosmetics.fields.backdrop,
});
export interface ModelPerks extends Schema.Schema.Type<typeof ModelPerks> {}

export const Perks = Schema.Struct({
  ...ModelPerks.fields,
  panelTheme: Cosmetics.fields.panelTheme,
});
export interface Perks extends Schema.Schema.Type<typeof Perks> {}

/** As saved. Someone who stopped supporting keeps their row. */
export const Support = Schema.Struct({
  cosmetics: StoredCosmetics,
  isEarlySupporter: Schema.Boolean,
  patreonTier: Schema.NullOr(SupportTier),
});
export interface Support extends Schema.Schema.Type<typeof Support> {}

export const badgeOf = (support: Support): Badge | null => {
  if (support.isEarlySupporter) return "early-supporter";
  return support.patreonTier === null ? null : "supporter";
};

/** What everyone sees on a supporter. Null without active support. */
export const perksOf = (support: Support | null): Perks | null => {
  const badge = support && badgeOf(support);
  return badge && Struct.assign(support.cosmetics, { badge });
};

/** Straight from the `Support` of a player, for a query. */
export const PerksOfSupport = Schema.NullOr(Support).pipe(
  Schema.decodeTo(Schema.NullOr(Perks), {
    decode: SchemaGetter.transform(perksOf),
    encode: SchemaGetter.forbidden(() => "Perks can't be saved"),
  }),
);
