import { Struct } from "effect";
import type { Html } from "effect/ui/html";

import type { ClanLinks, ClanPage } from "@runeprofile/domain/clan";
import { CLAN_LINKS } from "@runeprofile/runescape/clan-page";
import { GlobeIcon } from "@runeprofile/ui/icons";

import {
  DiscordIcon,
  TwitchIcon,
  TwitterIcon,
  YoutubeIcon,
} from "../components/icons.ts";

/** What the owner added to the page, with pictures that can be shown. */
export interface Branding {
  readonly logoUrl?: string | undefined;
  readonly bannerUrl?: string | undefined;
  readonly links: ClanLinks;
}

export const clanImageUrl = (file: string | null) =>
  file ? `/api/clan-images/${file}` : undefined;

export const brandingOf = (page: ClanPage): Branding => ({
  logoUrl: clanImageUrl(page.logo),
  bannerUrl: clanImageUrl(page.banner),
  links: page.links,
});

const ICONS = {
  discord: DiscordIcon,
  website: GlobeIcon,
  youtube: YoutubeIcon,
  twitch: TwitchIcon,
  x: TwitterIcon,
};

export const BrandingLinks = <M>(h: Html.H<M>, links: ClanLinks) => {
  const kinds = Struct.keys(ICONS).filter((kind) => links[kind]);
  return (
    kinds.length > 0 &&
    h.ul
      // On a phone they start under the logo, or they would reach the player.
      .class(
        "mt-3 flex flex-wrap gap-1.5 max-sm:absolute max-sm:left-0 max-sm:top-full",
      )
      .children(
        kinds.map((kind) =>
          h.li.key(kind).children(
            h.a
              .attrs({
                href: links[kind],
                target: "_blank",
                rel: "noopener noreferrer nofollow ugc",
              })
              .class(
                "flex h-control-small items-center gap-1.5 rounded-control bg-secondary px-2.5 text-xs font-semibold hover:bg-secondary-hover max-sm:px-2",
              )
              .children(
                ICONS[kind](h).class("size-4"),
                h.span.class("max-sm:sr-only").children(CLAN_LINKS[kind].label),
              ),
          ),
        ),
      )
  );
};
