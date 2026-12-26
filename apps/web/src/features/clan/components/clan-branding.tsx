import { Globe, Twitch, Youtube } from "lucide-react";

import { DiscordIcon } from "~/shared/components/icons";

const LINKS = {
  discord: { label: "Discord", Icon: DiscordIcon },
  website: { label: "Website", Icon: Globe },
  youtube: { label: "YouTube", Icon: Youtube },
  twitch: { label: "Twitch", Icon: Twitch },
} satisfies Record<
  string,
  { label: string; Icon: React.ComponentType<{ className?: string }> }
>;

export type ClanLinkKind = keyof typeof LINKS;

/** What a clan supporter can add to their clan's page. */
export type ClanBranding = {
  logoUrl?: string;
  bannerUrl?: string;
  links?: Partial<Record<ClanLinkKind, string>>;
};

export function ClanLinks({
  links,
}: {
  links: NonNullable<ClanBranding["links"]>;
}) {
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5">
      {(Object.keys(LINKS) as ClanLinkKind[]).map((kind) => {
        const { label, Icon } = LINKS[kind];
        return (
          links[kind] && (
            <li key={kind}>
              <a
                href={links[kind]}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="flex items-center gap-x-1.5 rounded-md border bg-background/80 px-2 py-1 text-xs font-medium hover:border-primary"
              >
                <Icon className="size-3.5" />
                {label}
              </a>
            </li>
          )
        );
      })}
    </ul>
  );
}
