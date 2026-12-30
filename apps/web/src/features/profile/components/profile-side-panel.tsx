import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useAtom } from "jotai";
import {
  Activity,
  Bot,
  ChartNoAxesCombined,
  LoaderCircle,
  SearchIcon,
  X,
} from "lucide-react";
import React from "react";
import { ErrorBoundary } from "react-error-boundary";

import { getHiscoreLeaderboardForAccountType } from "@runeprofile/runescape";

import HiscoresIcon from "~/core/assets/icons/hiscores.png";
import Logo from "~/core/assets/misc/logo.png";
import { DISCORD_INVITE_INK, PATREON_LINK } from "~/core/constants";
import {
  Hiscores,
  hiscoresQueryOptions,
} from "~/features/profile/components/hiscores";
import { ProfileActivities } from "~/features/profile/components/profile-activities";
import { isSearchDialogOpenAtom } from "~/features/search";
import { DiscordIcon, PatreonIcon } from "~/shared/components/icons";
import { Button, ButtonProps } from "~/shared/components/ui/button";
import { ScrollArea } from "~/shared/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTitle } from "~/shared/components/ui/sheet";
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

  const railRef = React.useRef<HTMLDivElement>(null);

  const hiscoresQuery = useQuery(
    hiscoresQueryOptions({
      username,
      leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
    }),
  );

  return (
    <>
      <div ref={railRef} className="w-16 bg-card z-50">
        <div className="sticky top-0 h-dvh overflow-y-auto scrollbar-hide flex flex-col items-center py-2 px-1 gap-y-2 *:shrink-0">
          <Link to="/" className="size-14">
            <SidePanelButton className="p-0" tooltip="Home page">
              <img src={Logo} className="w-full h-full" />
            </SidePanelButton>
          </Link>

          <Link to="/$username/progress" params={{ username }}>
            <SidePanelButton tooltip="Progress over time">
              <ChartNoAxesCombined className="size-6 stroke-secondary-foreground" />
            </SidePanelButton>
          </Link>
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
            className="mt-auto"
            tooltip="Search for a player"
            isActive={isSearchDialogOpen}
            onClick={() => setIsSearchDialogOpen(true)}
          >
            <SearchIcon className="stroke-secondary-foreground" />
          </SidePanelButton>
          <Link to="/info/discord-bot">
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
            tooltip="Support on Patreon"
            onClick={() => window.open(PATREON_LINK, "_blank")}
            role="link"
          >
            <PatreonIcon className="size-6" />
          </SidePanelButton>
        </div>
      </div>
      <SidePanelSheet
        title="Hiscores"
        isOpen={isHiscoresOpen}
        onClose={() => setIsHiscoresOpen(false)}
        railRef={railRef}
      >
        <Hiscores
          username={username}
          accountTypeId={accountTypeId}
          className="pr-2"
        />
      </SidePanelSheet>
      <SidePanelSheet
        title="Activities"
        isOpen={isActivitiesOpen}
        onClose={() => setIsActivitiesOpen(false)}
        railRef={railRef}
      >
        <ProfileActivities
          username={username}
          enabled={isActivitiesOpen}
          className="p-4"
        />
      </SidePanelSheet>
    </>
  );
}

/** Slides out from behind the rail and stays in view while the page scrolls. */
function SidePanelSheet({
  title,
  isOpen,
  onClose,
  railRef,
  children,
}: {
  /** For screen readers only. */
  title: string;
  isOpen: boolean;
  onClose: () => void;
  railRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  return (
    <ErrorBoundary fallback={null}>
      <div className="pointer-events-none absolute inset-y-0 right-16 z-40 flex items-start">
        <Sheet
          modal={false}
          open={isOpen}
          onOpenChange={(open) => !open && onClose()}
        >
          <SheetContent
            aria-describedby={undefined}
            className="pointer-events-auto sticky inset-auto top-0 h-dvh max-h-full w-[75vw] max-w-[400px] bg-card/50 p-0 outline-none backdrop-blur-md"
            onOpenAutoFocus={(event) => {
              // The panel itself, as focusing its first tile opens a tooltip.
              event.preventDefault();
              (event.currentTarget as HTMLElement).focus();
            }}
            onEscapeKeyDown={(event) => {
              // An open menu goes first.
              if (document.querySelector("[role=menu]")) event.preventDefault();
            }}
            onFocusOutside={(event) => event.preventDefault()}
            onPointerDownOutside={(event) => {
              // The rail's own buttons open, close and switch panels.
              if (railRef.current?.contains(event.target as Node))
                event.preventDefault();
            }}
          >
            <SheetTitle className="sr-only">{title}</SheetTitle>
            <ScrollArea className="h-full shadow-2xl [&>[data-radix-scroll-area-viewport]]:overscroll-contain">
              {children}
            </ScrollArea>
          </SheetContent>
        </Sheet>
      </div>
    </ErrorBoundary>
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
