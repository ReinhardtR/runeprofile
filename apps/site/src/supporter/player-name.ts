import type { Html } from "effect/ui/html";

import type { AccountType } from "@runeprofile/domain/account";
import type { NamePerks } from "@runeprofile/domain/perks";
import { Face } from "@runeprofile/ui/face";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { accountTypeIcon, clanRankIcon } from "@runeprofile/ui/sprites";

import { pictureOf } from "../components/player-picture.ts";
import { AppRoute } from "../routes.ts";
import { SupporterName } from "./supporter-name.ts";

const ICON = { size: 16, class: "shrink-0 drop-shadow-solid" };

/**
 * A clan member's rank, account type and name, linked to their profile. In the
 * size of the text around it.
 */
export const PlayerName = <M>(
  h: Html.H<M>,
  options: {
    readonly username: string;
    readonly accountType: AccountType;
    readonly rank: { readonly icon: number | null; readonly title?: string };
    readonly perks: NamePerks | null;
    /** Where the same player can be named more than once. */
    readonly key?: string | undefined;
    readonly hasFace?: boolean | undefined;
  },
) => {
  const { username, accountType, rank, perks, key, hasFace } = options;
  return h.a
    .attr("href", AppRoute.Profile.href({ params: { username } }))
    .class(
      "inline-flex min-w-0 items-center gap-x-1.5 font-runescape font-bold text-osrs-white solid-text-shadow hover:underline",
    )
    .children(
      hasFace && Face(h, { username, picture: pictureOf(username, "face") }),
      GameIcon(h, {
        ...ICON,
        src: clanRankIcon(`${rank.icon}`),
        alt: rank.title ?? "Clan rank",
      }),
      GameIcon(h, {
        ...ICON,
        src: accountTypeIcon(accountType.key),
        alt: accountType.name,
      }),
      SupporterName(h, {
        username,
        perks,
        key,
        class: "truncate",
        title: username,
      }),
    );
};
