import type { Scope } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { ProfileSearchResult } from "@runeprofile/contract/site/profiles";
import type { FoundClan, FoundGroup } from "@runeprofile/contract/site/search";
import { BadgeImage, badgeSpace } from "@runeprofile/ui/badge-image";
import { Face } from "@runeprofile/ui/face";
import { formatNumber, plural } from "@runeprofile/ui/numbers";
import { PlayerName } from "@runeprofile/ui/player-name";

import { pictureOf } from "../components/player-picture.ts";
import { AppRoute } from "../routes.ts";
import { ClanTile } from "./clan-tile.ts";

/** Next to the name of a clan whose page is made by someone who supports us. */
export const ClanHeart = <M>(h: Html.H<M>) =>
  h.span
    .class(badgeSpace)
    .style({ width: "14px" })
    .children(BadgeImage(h, { badge: "supporter", size: 14 }));

export const activeThisWeek = (active: number) =>
  `${formatNumber(active)} active this week`;

/** One of what a search found. */
export interface Row {
  readonly name: string;
  readonly isSupporter: boolean;
  readonly to: AppRoute;
  /** Only for the tab that is open. */
  readonly draw: <M>(h: Html.H<M>) => View.Input<M, Scope.Scope>;
}

/** On a phone, what else there is to say goes under the name. */
const Line = <M, R = never>(
  h: Html.H<M>,
  options: {
    readonly picture: View.Content<M, R>;
    readonly name: View.Input<M>;
    readonly more: ReadonlyArray<string | null>;
  },
) => [
  options.picture,
  h.span
    .class(
      "flex min-w-0 flex-1 justify-between gap-x-4 gap-y-1 max-sm:flex-col sm:items-center",
    )
    .children(
      h.span
        .class("flex min-w-0 items-center gap-1.5 font-semibold")
        .children(options.name),
      h.span
        .class("truncate text-xs text-muted-foreground sm:text-sm")
        .children(options.more.filter((part) => part !== null).join(" · ")),
    ),
];

export const playerRow = (player: ProfileSearchResult): Row => {
  const { username, accountType, perks, clanName, totalLevel } = player;
  return {
    name: username,
    isSupporter: perks !== null,
    to: AppRoute.Profile({ params: { username } }),
    draw: (h) =>
      Line(h, {
        picture: Face(h, { username, picture: pictureOf(username, "face") }),
        name: PlayerName(h, { username, accountType, perks }),
        more: [
          clanName,
          totalLevel === null ? null : `level ${formatNumber(totalLevel)}`,
        ],
      }),
  };
};

export const clanRow = (clan: FoundClan): Row => {
  const { name, logo, isSupporter, members, active } = clan;
  return {
    name,
    isSupporter,
    to: AppRoute.Clan({ params: { name } }),
    draw: (h) =>
      Line(h, {
        picture: ClanTile(h, { name, logo, isSupporter }),
        name: [
          h.span.class("truncate").children(name),
          isSupporter && ClanHeart(h),
        ],
        more: [plural(members, "member"), activeThisWeek(active)],
      }),
  };
};

export const groupRow = ({ name, members }: FoundGroup): Row => ({
  name,
  isSupporter: false,
  to: AppRoute.Group({ params: { name } }),
  draw: (h) =>
    Line(h, {
      picture: ClanTile(h, { name }),
      name: h.span.class("truncate").children(name),
      more: [plural(members, "member")],
    }),
});
