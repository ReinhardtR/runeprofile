import { Link } from "@tanstack/react-router";
import { useAtom } from "jotai";
import { Info, Pause, Play } from "lucide-react";

import { Cosmetics, SupporterBadge } from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import ClanRankIcons from "~/core/assets/clan-rank-icons.json";
import {
  PlayerModel,
  isAnimatingAtom,
} from "~/features/profile/components/character/player-scene";
import { Badge, StyledName, backdropGlow } from "~/features/supporter";
import { GameIcon } from "~/shared/components/icons";
import { DetailList, Panel } from "~/shared/components/osrs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/shared/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, formatDate, formatRelativeTime } from "~/shared/utils";

type CharacterCardProps = {
  profile: Pick<
    Profile,
    | "username"
    | "accountType"
    | "clan"
    | "groupName"
    | "createdAt"
    | "updatedAt"
  >;
  cosmetics?: Cosmetics;
  badge?: SupporterBadge;
  className?: string;
};

/** The player's 3D model with their name, and links to their clan and group. */
export function CharacterCard({
  profile,
  cosmetics,
  badge,
  className,
}: CharacterCardProps) {
  const { username, accountType, clan, groupName } = profile;
  const [isAnimating, setIsAnimating] = useAtom(isAnimatingAtom);

  const accountTypeIcon =
    AccountTypeIcons[accountType.key as keyof typeof AccountTypeIcons];

  return (
    <Panel className={cn("flex flex-col", className)}>
      {/* A faint vignette, so the player doesn't stand on a flat fill. */}
      <div className="absolute inset-[7px] bg-[radial-gradient(ellipse_72%_66%_at_50%_52%,rgb(255_255_255/0.0175),transparent_45%,rgb(0_0_0/0.25))]" />
      {cosmetics?.backdrop && (
        <div
          className="absolute inset-[7px]"
          style={{ background: backdropGlow(cosmetics.backdrop) }}
        />
      )}

      <header className="pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center gap-x-2 p-3 text-xl font-bold leading-none text-osrs-white">
        <GameIcon
          src={accountTypeIcon}
          alt={accountType.name}
          size={18}
          className="drop-shadow-solid"
        />
        <h1>
          <StyledName username={username} effect={cosmetics?.nameEffect} />
        </h1>
        {badge && <Badge badge={badge} />}
      </header>

      <div className="relative min-h-0 flex-1">
        <div className="profile-unscaled absolute inset-0">
          <PlayerModel
            username={username}
            isAnimating={isAnimating}
            backdrop={cosmetics?.backdrop}
          />
        </div>
      </div>

      <div className="absolute bottom-4 left-4 z-20 flex flex-col gap-y-1">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={isAnimating ? "Pause animation" : "Play animation"}
              onClick={() => setIsAnimating(!isAnimating)}
              className={cn(OVERLAY_CLASS, "cursor-pointer p-1")}
            >
              {isAnimating ? (
                <Pause className="size-4" />
              ) : (
                <Play className="size-4" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {isAnimating ? "Pause animation" : "Play animation"}
          </TooltipContent>
        </Tooltip>
        <Popover>
          <PopoverTrigger
            aria-label="Profile dates"
            className={cn(OVERLAY_CLASS, "cursor-pointer p-1")}
          >
            <Info className="size-4" />
          </PopoverTrigger>
          <PopoverContent className="w-[260px] px-2.5 py-1.5" side="top">
            <DetailList
              rows={[
                { label: "Created", value: formatDate(profile.createdAt) },
                {
                  label: "Updated",
                  value: formatRelativeTime(profile.updatedAt),
                },
              ]}
            />
          </PopoverContent>
        </Popover>
      </div>

      <div className="absolute bottom-4 right-4 z-20 flex max-w-[180px] flex-col gap-y-1">
        {groupName && (
          <Link
            to="/group/$name"
            params={{ name: groupName }}
            className={AFFILIATION_CLASS}
          >
            <GameIcon src={accountTypeIcon} alt="Group" size={16} />
            <span className="truncate">{groupName}</span>
          </Link>
        )}
        {clan && (
          <Link
            to="/clan/$name"
            params={{ name: clan.name }}
            title={clan.title}
            className={AFFILIATION_CLASS}
          >
            <GameIcon
              src={
                ClanRankIcons[String(clan.icon) as keyof typeof ClanRankIcons]
              }
              alt={clan.title}
              size={16}
            />
            <span className="truncate">{clan.name}</span>
          </Link>
        )}
      </div>
    </Panel>
  );
}

const OVERLAY_CLASS =
  "rounded-md border border-border bg-background/80 text-osrs-orange transition-colors hover:border-primary";

const AFFILIATION_CLASS = cn(
  OVERLAY_CLASS,
  "flex items-center gap-x-2 px-4 py-1 font-bold hover:bg-background hover:underline",
);
