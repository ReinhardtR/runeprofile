import { Globe, Twitch, Youtube } from "lucide-react";
import React from "react";

import {
  CLAN_LINKS,
  CLAN_LINK_KINDS,
  ClanLinkKind,
  ClanLinks,
} from "@runeprofile/runescape";

import { clanImageUrl } from "~/core/api";
import { Clan } from "~/features/clan/queries";
import { DiscordIcon } from "~/shared/components/icons";

/** What a clan supporter added to their clan's page. */
export type ClanBranding = {
  logoUrl?: string;
  bannerUrl?: string;
  links: ClanLinks;
};

export const getClanBranding = (
  page: Clan["page"],
): ClanBranding | undefined =>
  page
    ? {
        logoUrl: page.logo ? clanImageUrl(page.logo) : undefined,
        bannerUrl: page.banner ? clanImageUrl(page.banner) : undefined,
        links: page.links,
      }
    : undefined;

const ICONS: Record<
  ClanLinkKind,
  React.ComponentType<{ className?: string }>
> = {
  discord: DiscordIcon,
  website: Globe,
  youtube: Youtube,
  twitch: Twitch,
};

export function ClanLinkList({ links }: { links: ClanLinks }) {
  const kinds = CLAN_LINK_KINDS.filter((kind) => links[kind]);
  if (kinds.length === 0) return null;
  return (
    // On a phone the player stands right there, so they go down the side.
    <ul className="mt-3 flex flex-wrap gap-1.5 max-sm:absolute max-sm:left-0 max-sm:top-full max-sm:flex-col">
      {kinds.map((kind) => {
        const Icon = ICONS[kind];
        return (
          <li key={kind}>
            <a
              href={links[kind]}
              target="_blank"
              rel="noopener noreferrer nofollow ugc"
              className="flex items-center gap-x-1.5 rounded-md border bg-background/80 px-2 py-1 text-xs max-sm:p-2 font-medium hover:border-primary"
            >
              <Icon className="size-3.5" />
              <span className="max-sm:sr-only">{CLAN_LINKS[kind].label}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
