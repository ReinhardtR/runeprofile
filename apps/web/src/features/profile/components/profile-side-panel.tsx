import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAtom } from "jotai";
import { Activity, Bot, LoaderCircle, SearchIcon, X } from "lucide-react";
import React from "react";
import { ErrorBoundary } from "react-error-boundary";

import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape";

import HiscoresIcon from "~/core/assets/icons/hiscores.png";
import Logo from "~/core/assets/misc/logo.png";
import { DISCORD_INVITE_INK } from "~/core/constants";
import {
  Hiscores,
  hiscoresQueryOptions,
} from "~/features/profile/components/hiscores";
import { ProfileActivities } from "~/features/profile/components/profile-activities";
import { isSearchDialogOpenAtom } from "~/features/search";
import { DiscordIcon, KofiIcon } from "~/shared/components/icons";
import { Button, ButtonProps } from "~/shared/components/ui/button";
import { ScrollArea } from "~/shared/components/ui/scroll-area";
import { Sheet, SheetContent } from "~/shared/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn } from "~/shared/utils";

export function ProfileSidePanel({
  username,
  accountTypeId = 0,
}: {
  username: string;
  accountTypeId?: number;
}) {
  const [isSearchDialogOpen, setIsSearchDialogOpen] = useAtom(
    isSearchDialogOpenAtom,
  );
  const [isHiscoresOpen, setIsHiscoresOpen] = React.useState(false);
  const [isActivitiesOpen, setIsActivitiesOpen] = React.useState(false);

  const hiscoresQuery = useQuery(
    hiscoresQueryOptions({
      username,
      leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
    }),
  );

  return (
    <>
      <div className="w-16 bg-card flex flex-col items-center py-2 px-1 z-50 gap-y-2">
        <Link to="/" className="size-14">
          <SidePanelButton className="p-0" tooltip="Home page">
            <img src={Logo} className="w-full h-full" />
          </SidePanelButton>
        </Link>

        <SidePanelButton
          tooltip="Search for a player"
          isActive={isSearchDialogOpen}
          onClick={() => setIsSearchDialogOpen(true)}
        >
          <SearchIcon className="stroke-secondary-foreground" />
        </SidePanelButton>
        <SidePanelButton
          onClick={() => {
            setIsHiscoresOpen((v) => !v);
            setIsActivitiesOpen(false);
          }}
          isActive={isHiscoresOpen}
          isLoading={hiscoresQuery.isPending}
          isError={hiscoresQuery.isError}
          tooltip={
            hiscoresQuery.isError
              ? "Hiscores not found"
              : isHiscoresOpen
                ? "Close Hiscores panel"
                : "Open Hiscores panel"
          }
        >
          <img src={HiscoresIcon} width={25} height={25} />
        </SidePanelButton>
        <SidePanelButton
          onClick={() => {
            setIsActivitiesOpen((v) => !v);
            setIsHiscoresOpen(false);
          }}
          isActive={isActivitiesOpen}
          tooltip={
            isActivitiesOpen
              ? "Close Activities panel"
              : "Open Activities panel"
          }
        >
          <Activity className="size-6 stroke-secondary-foreground" />
        </SidePanelButton>

        <Link to="/info/discord-bot" className="mt-auto">
          <SidePanelButton className="group" tooltip="Discord Bot">
            <Bot className="size-6 group-hover:text-secondary-foreground" />
          </SidePanelButton>
        </Link>

        <SidePanelButton
          className="bg-primary group"
          tooltip="Join the Discord"
          onClick={() => window.open(DISCORD_INVITE_INK, "_blank")}
          role="link"
        >
          <DiscordIcon className="size-12 group-hover:text-secondary-foreground" />
        </SidePanelButton>

        <SidePanelButton
          className="bg-secondary group hover:bg-secondary/80"
          tooltip="Donate on Ko-fi"
          onClick={() => window.open("https://ko-fi.com/runeprofile", "_blank")}
          role="link"
        >
          <KofiIcon className="size-12 group-hover:text-primary-foreground" />
        </SidePanelButton>
      </div>
      <ErrorBoundary fallback={null}>
        <Sheet modal={false} open={isHiscoresOpen}>
          <SheetContent className="absolute p-0 right-16 max-w-[400px] backdrop-blur-md bg-card/50 z-40">
            <ScrollArea className="h-full shadow-2xl">
              <Hiscores
                username={username}
                accountTypeId={accountTypeId}
                className="pr-2"
              />
            </ScrollArea>
          </SheetContent>
        </Sheet>
      </ErrorBoundary>
      <ErrorBoundary fallback={null}>
        <Sheet modal={false} open={isActivitiesOpen}>
          <SheetContent className="absolute p-0 right-16 max-w-[400px] backdrop-blur-md bg-card/50 z-40">
            <ScrollArea className="h-full shadow-2xl">
              <ProfileActivities
                username={username}
                enabled={isActivitiesOpen}
                className="p-4"
              />
            </ScrollArea>
          </SheetContent>
        </Sheet>
      </ErrorBoundary>
    </>
  );
}

function SidePanelButton({
  className,
  tooltip,
  isActive,
  isLoading,
  isError,
  children,
  ...props
}: ButtonProps & {
  isActive?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  tooltip?: React.ReactNode;
}) {
  const RenderedButton = (
    <Button
      className={cn(
        "relative size-14 bg-accent hover:bg-secondary",
        isActive && "bg-secondary",
        isError && "cursor-not-allowed",
        className,
      )}
      disabled={isLoading}
      {...props}
      onClick={isError ? undefined : props.onClick}
    >
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-md">
          <LoaderCircle className="animate-spin size-8" />
        </div>
      )}
      {isError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-md">
          <X className="size-8 stroke-destructive" />
        </div>
      )}
      {children}
    </Button>
  );

  if (!!tooltip) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{RenderedButton}</TooltipTrigger>
        <TooltipContent side="left" className="z-[60]">
          {tooltip}
        </TooltipContent>
      </Tooltip>
    );
  }

  return RenderedButton;
}
