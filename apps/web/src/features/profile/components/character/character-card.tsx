import { Link } from "@tanstack/react-router";
import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";
import { Pause, Play } from "lucide-react";

import { Profile } from "~/core/api";
import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import ClanRankIcons from "~/core/assets/clan-rank-icons.json";
import { PlayerModel } from "~/features/profile/components/character/player-scene";
import { GameIcon } from "~/shared/components/icons";
import { DetailList, Panel } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, formatDate, formatRelativeTime } from "~/shared/utils";

const isAnimatingAtom = atomWithStorage("character-animation", true);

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
  className?: string;
};

/** The player's 3D model with their name, and links to their clan and group. */
export function CharacterCard({ profile, className }: CharacterCardProps) {
  const { username, accountType, clan, groupName } = profile;
  const [isAnimating, setIsAnimating] = useAtom(isAnimatingAtom);

  const accountTypeIcon =
    AccountTypeIcons[accountType.key as keyof typeof AccountTypeIcons];

  return (
    <Panel className={cn("flex flex-col", className)}>
      {/* A pool of light, so dark outfits don't sink into the stone. */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_50%_58%,rgb(255_244_214/0.13),transparent)]" />

      <header className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-y-1.5">
        <div className="flex items-center gap-x-2">
          <GameIcon
            src={accountTypeIcon}
            alt={accountType.name}
            size={26}
            className="drop-shadow-solid"
          />
          <h1 className="osrs-title text-osrs-white">{username}</h1>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <p
              className="pointer-events-auto cursor-default text-osrs-light-gray"
              suppressHydrationWarning
            >
              Updated {formatRelativeTime(profile.updatedAt)}
            </p>
          </TooltipTrigger>
          <TooltipContent>
            <DetailList
              rows={[
                { label: "Created", value: formatDate(profile.createdAt) },
                { label: "Updated", value: formatDate(profile.updatedAt) },
              ]}
            />
          </TooltipContent>
        </Tooltip>
      </header>

      <div className="relative min-h-0 flex-1 pt-10">
        <PlayerModel username={username} isAnimating={isAnimating} />
      </div>

      <footer className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex items-end justify-between gap-x-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={isAnimating ? "Pause animation" : "Play animation"}
              onClick={() => setIsAnimating(!isAnimating)}
              className="osrs-button pointer-events-auto flex size-7 shrink-0 cursor-pointer items-center justify-center text-osrs-orange"
            >
              {isAnimating ? (
                <Pause className="size-3.5" fill="currentColor" />
              ) : (
                <Play className="size-3.5" fill="currentColor" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {isAnimating ? "Pause animation" : "Play animation"}
          </TooltipContent>
        </Tooltip>

        <div className="flex min-w-0 flex-col items-end gap-y-1">
          {groupName && (
            <Link
              to="/group/$name"
              params={{ name: groupName }}
              className={AFFILIATION_CLASS}
            >
              <GameIcon src={accountTypeIcon} alt="Group" size={13} />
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
                size={13}
              />
              <span className="truncate">{clan.name}</span>
            </Link>
          )}
        </div>
      </footer>
    </Panel>
  );
}

const AFFILIATION_CLASS =
  "osrs-button pointer-events-auto flex h-7 max-w-full items-center gap-x-1.5 px-1.5 text-osrs-orange hover:text-osrs-white";
