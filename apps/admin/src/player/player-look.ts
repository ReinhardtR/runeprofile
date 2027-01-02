import type { Html } from "effect/ui/html";

import { perksOf } from "@runeprofile/domain/perks";
import { BACKDROPS, PANEL_THEMES } from "@runeprofile/runescape/cosmetics";
import { boxClass } from "@runeprofile/ui/box";
import { Facts } from "@runeprofile/ui/facts";
import { StyledName } from "@runeprofile/ui/styled-name";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import { PerkSwitches } from "../accounts/perk-switches.ts";

const PATREON = { supporter: "Supporter", clan: "Clan supporter" };

/** What they may have, and what they picked, also when that is off now. */
export const PlayerLook = <M>(h: Html.H<M>, account: Account) => {
  const { support } = account;
  const { backdrop, panelTheme } = support?.cosmetics ?? {};
  const tier = support?.patreonTier ?? null;
  return h.section.class(boxClass, "flex flex-col gap-4").children(
    h.h2.class("text-title").children("Look and perks"),
    PerkSwitches(h, { props: { account } }),
    Facts(h, [
      ["Patreon", tier === null ? "No" : PATREON[tier]],
      [
        "Name",
        h.span
          .class("font-runescape text-name font-bold solid-text-shadow")
          .children(
            StyledName(h, {
              username: knownAs(account),
              effect: perksOf(support)?.nameEffect,
            }),
          ),
      ],
      ["Panels", panelTheme ? PANEL_THEMES[panelTheme] : "Normal"],
      ["Backdrop", backdrop ? BACKDROPS[backdrop] : "None"],
    ]),
  );
};
