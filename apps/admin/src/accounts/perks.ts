import type { Perk } from "./account.ts";

export const PERKS: Record<
  Perk,
  { readonly label: string; readonly hint: string }
> = {
  isEarlySupporter: {
    label: "Early supporter",
    hint: "For life, for Ko-fi donors",
  },
  hasFreeClanPerks: {
    label: "Free clan perks",
    hint: "Without Patreon",
  },
  isClanEditor: {
    label: "Clan editor",
    hint: "Without being the owner",
  },
};
