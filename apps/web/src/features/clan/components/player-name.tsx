import { Link } from "@tanstack/react-router";

import { Profile } from "~/core/api";
import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import ClanRankIcons from "~/core/assets/clan-rank-icons.json";
import { NamePerks, SupporterName } from "~/features/supporter";
import { GameIcon } from "~/shared/components/icons";
import { cn } from "~/shared/utils";

const ICON_SIZE = 16;

/** A clan member's rank, account type and name, linked to their profile. */
export function PlayerName({
  username,
  accountType,
  rankIcon,
  rankTitle = "Clan rank",
  perks,
  className,
}: {
  username: string;
  accountType: Profile["accountType"];
  rankIcon: number | null;
  rankTitle?: string;
  perks?: NamePerks;
  className?: string;
}) {
  const icons = [
    {
      src: ClanRankIcons[String(rankIcon) as keyof typeof ClanRankIcons],
      alt: rankTitle,
    },
    {
      src: AccountTypeIcons[accountType.key as keyof typeof AccountTypeIcons],
      alt: accountType.name,
    },
  ];
  return (
    <Link
      to="/$username"
      params={{ username }}
      className={cn(
        "inline-flex min-w-0 items-center gap-x-1.5 font-runescape text-lg font-bold leading-none text-osrs-white solid-text-shadow hover:underline",
        className,
      )}
    >
      {icons.map(
        ({ src, alt }) =>
          src && (
            <GameIcon
              key={alt}
              src={src}
              alt={alt}
              size={ICON_SIZE}
              className="shrink-0 drop-shadow-solid-sm"
            />
          ),
      )}
      <SupporterName username={username} perks={perks} className="truncate" />
    </Link>
  );
}
