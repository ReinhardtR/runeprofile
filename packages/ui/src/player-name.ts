import type { Html } from "effect/ui/html";

import type { AccountType } from "@runeprofile/domain/account";
import type { NamePerks } from "@runeprofile/domain/perks";

import { BadgeImage, badgeSpace } from "./badge-image.ts";
import { GameIcon } from "./game-icon.ts";
import { accountTypeIcon, clanRankIcon } from "./sprites.ts";
import { StyledName } from "./styled-name.ts";

export interface Player {
  readonly username: string;
  readonly accountType?: AccountType;
  readonly clanIcon?: number | null;
  readonly perks?: NamePerks | null;
}

const ICON = { size: 16, class: "shrink-0 drop-shadow-solid" };
const BADGE_SIZE = 14;

/** A player as they are known: rank, account type, name and badge. */
export const PlayerName = <M>(h: Html.H<M>, player: Player) => {
  const { accountType, clanIcon, perks, username } = player;
  return h.span
    .class(
      "inline-flex min-w-0 items-center gap-x-1.5 font-runescape text-name font-bold text-osrs-white solid-text-shadow",
    )
    .children(
      GameIcon(h, {
        ...ICON,
        src: clanRankIcon(`${clanIcon}`),
        alt: "Clan rank",
      }),
      accountType &&
        GameIcon(h, {
          ...ICON,
          src: accountTypeIcon(accountType.key),
          alt: accountType.name,
        }),
      StyledName(h, { username, effect: perks?.nameEffect }).class(
        "relative top-[0.08em] truncate py-0.5",
      ),
      perks &&
        h.span
          .class(badgeSpace)
          .style({ width: `${BADGE_SIZE}px` })
          .children(BadgeImage(h, { badge: perks.badge, size: BADGE_SIZE })),
    );
};
