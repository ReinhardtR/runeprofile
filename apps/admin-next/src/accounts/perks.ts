import type { Perk } from "./account.ts";

export const PERKS: Record<
  Perk,
  { readonly label: string; readonly hint: string }
> = {
  isEarlySupporter: {
    label: "Early Supporter",
    hint: "Supporter perks for life, for Ko-fi donors",
  },
  hasFreeClanPerks: {
    label: "Free Clan Perks",
    hint: "Clan perks without Patreon",
  },
  isClanEditor: {
    label: "Clan Editor",
    hint: "Can change their clan's page without being its owner. Still needs clan perks",
  },
};
