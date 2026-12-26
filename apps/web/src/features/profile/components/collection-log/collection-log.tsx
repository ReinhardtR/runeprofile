import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import React from "react";

import {
  COLLECTION_LOG_TABS,
  COLLECTION_LOG_TO_CA_BOSS_MAP,
  COMBAT_ACHIEVEMENT_BOSSES,
  CollectionLogPage,
  CollectionLogTab,
  getHiscoreKillCounts,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementsIcon from "~/core/assets/icons/combat-achievements-small.png";
import {
  KillCount,
  KillCounts,
} from "~/features/profile/components/collection-log/kill-counts";
import {
  LogItem,
  Share,
} from "~/features/profile/components/collection-log/log-item";
import { hiscoresQueryOptions } from "~/features/profile/components/hiscores";
import {
  OwnedItem,
  findCollectionLogPage,
  getOwnedItems,
  getPageProgress,
  getProgressClass,
} from "~/features/profile/utils/collection-log";
import { Panel, ScrollArea } from "~/shared/components/osrs";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "~/shared/components/ui/command";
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
import { cn } from "~/shared/utils";

type CollectionLogBaseProps = {
  title?: React.ReactNode;
  items: Profile["items"];
  page: string;
  onPageChange: (page: string) => void;
  className?: string;
};

/** One player's log, with kill counts from the hiscores. */
export function CollectionLog({
  username,
  accountTypeId,
  ...props
}: CollectionLogBaseProps & {
  username: string;
  accountTypeId: number;
  onViewCombatAchievements: (bossName: string) => void;
}) {
  const { data: hiscores } = useQuery(
    hiscoresQueryOptions({
      username,
      leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
    }),
  );
  const { page } = findCollectionLogPage(props.page);
  const owned = React.useMemo(
    () => getOwnedItems(props.items, { withDates: true }),
    [props.items],
  );

  const killCounts = getHiscoreKillCounts(page).map(([hiscoreName, label]) => {
    const entry = hiscores?.activities.find((a) => a.name === hiscoreName);
    return { label, count: entry ? Math.max(entry.score, 0) : null };
  });

  return (
    <CollectionLogPanel {...props} owned={owned} killCounts={killCounts} />
  );
}

/** A group's merged log, showing who has what. */
export function GroupCollectionLog({
  itemDistribution,
  killCountDistribution,
  ...props
}: CollectionLogBaseProps & {
  itemDistribution: Map<number, { username: string; quantity: number }[]>;
  killCountDistribution: Map<string, { username: string; count: number }[]>;
}) {
  const { page } = findCollectionLogPage(props.page);
  const owned = React.useMemo(
    () => getOwnedItems(props.items, { withDates: false }),
    [props.items],
  );

  const killCounts = getHiscoreKillCounts(page).map(([, label]) => {
    // -1 marks a member who isn't ranked on the hiscores.
    const shares = killCountDistribution
      .get(label)
      ?.map(({ username, count }) => ({
        username,
        count: count === -1 ? null : count,
      }));
    return {
      label,
      count:
        shares?.reduce((sum, share) => sum + (share.count ?? 0), 0) ?? null,
      shares,
    };
  });

  return (
    <CollectionLogPanel
      {...props}
      owned={owned}
      killCounts={killCounts}
      getShares={(id) =>
        itemDistribution
          .get(id)
          ?.map(({ username, quantity }) => ({ username, count: quantity }))
      }
    />
  );
}

function CollectionLogPanel({
  title,
  page: pageName,
  onPageChange,
  owned,
  killCounts,
  getShares,
  onViewCombatAchievements,
  className,
}: CollectionLogBaseProps & {
  owned: Map<number, OwnedItem>;
  killCounts: KillCount[];
  getShares?: (itemId: number) => Share[] | undefined;
  onViewCombatAchievements?: (bossName: string) => void;
}) {
  const { tab, page } = findCollectionLogPage(pageName);
  const progress = getPageProgress(page, owned);

  const caBossName = COLLECTION_LOG_TO_CA_BOSS_MAP[page.name] ?? page.name;
  const hasCombatAchievements = (
    COMBAT_ACHIEVEMENT_BOSSES as readonly string[]
  ).includes(caBossName);

  return (
    <Panel
      title={title}
      className={cn("@container h-[480px] p-1 text-osrs-orange", className)}
    >
      <div className="flex h-full flex-col">
        <PageSelect
          page={page}
          owned={owned}
          onPageChange={onPageChange}
          className="@xl:hidden"
        />
        <TabList
          tab={tab}
          onPageChange={onPageChange}
          className="hidden @xl:flex"
        />
        <div className="osrs-well flex min-h-0 flex-1">
          <PageList
            // Remounted per tab, so a new tab starts scrolled to the top.
            key={tab.name}
            tab={tab}
            page={page}
            owned={owned}
            onPageChange={onPageChange}
            className="hidden w-[204px] shrink-0 border-r border-[#3d3c38] @xl:flex"
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="flex items-start gap-x-2 border-b border-[#3d3c38] p-2">
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="hidden font-bold @xl:block">{page.name}</h3>
                <p>
                  Obtained:{" "}
                  <span
                    className={getProgressClass(progress) ?? "text-osrs-yellow"}
                  >
                    {progress.obtained}/{progress.total}
                  </span>
                </p>
                <KillCounts killCounts={killCounts} />
              </div>
              {hasCombatAchievements && onViewCombatAchievements && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`View ${caBossName} combat achievements`}
                      onClick={() => onViewCombatAchievements(caBossName)}
                      className="osrs-plate flex h-8 w-11 shrink-0 cursor-pointer items-center justify-center"
                    >
                      <img src={CombatAchievementsIcon} alt="" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>View Combat Achievements</TooltipContent>
                </Tooltip>
              )}
            </header>
            <ScrollArea
              key={page.name}
              className="min-h-0"
              contentClassName="grid auto-rows-[64px] grid-cols-[repeat(auto-fill,minmax(72px,1fr))] content-start justify-items-center gap-y-1 p-1.5"
            >
              {page.items.map((id) => (
                <LogItem
                  key={id}
                  id={id}
                  owned={owned.get(id)}
                  shares={getShares?.(id)}
                />
              ))}
            </ScrollArea>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function TabList({
  tab,
  onPageChange,
  className,
}: {
  tab: CollectionLogTab;
  onPageChange: (page: string) => void;
  className?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      aria-label="Collection log section"
      value={tab.name}
      onValueChange={(name) => {
        const next = COLLECTION_LOG_TABS.find((t) => t.name === name);
        if (next) onPageChange(next.pages[0].name.toLowerCase());
      }}
      className={cn("gap-x-px", className)}
    >
      {COLLECTION_LOG_TABS.map(({ name }) => (
        <ToggleGroup.Item
          key={name}
          value={name}
          className="osrs-tab h-[26px] flex-1 cursor-pointer text-center data-[state=on]:text-osrs-white"
        >
          {name}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

type PageNavigationProps = {
  page: CollectionLogPage;
  owned: Map<number, OwnedItem>;
  onPageChange: (page: string) => void;
  className?: string;
};

function PageList({
  tab,
  page,
  owned,
  onPageChange,
  className,
}: PageNavigationProps & { tab: CollectionLogTab }) {
  return (
    <ToggleGroup.Root
      type="single"
      orientation="vertical"
      aria-label="Collection log page"
      value={page.name}
      onValueChange={(name) => {
        if (name) onPageChange(name.toLowerCase());
      }}
      className={className}
    >
      <ScrollArea contentClassName="flex flex-col">
        {tab.pages.map((p) => (
          <ToggleGroup.Item
            key={p.name}
            value={p.name}
            className={cn(
              "shrink-0 cursor-pointer truncate px-1.5 py-[3px] text-start outline-none odd:bg-white/[0.04] hover:bg-white/10 focus-visible:bg-white/10 data-[state=on]:bg-white/[0.17]",
              getProgressClass(getPageProgress(p, owned)),
            )}
          >
            {p.name}
          </ToggleGroup.Item>
        ))}
      </ScrollArea>
    </ToggleGroup.Root>
  );
}

/** Stands in for the tabs and page list where there's no room for them. */
function PageSelect({
  page,
  owned,
  onPageChange,
  className,
}: PageNavigationProps) {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        className={cn(
          "osrs-button mb-1 flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-x-1 font-bold",
          className,
        )}
      >
        <span className="truncate">{page.name}</span>
        <ChevronDown className="size-4" />
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0">
        <Command>
          <CommandInput placeholder="Search page..." />
          <CommandList>
            <CommandEmpty>No page found.</CommandEmpty>
            {COLLECTION_LOG_TABS.map((tab) => (
              <CommandGroup heading={tab.name} key={tab.name}>
                {tab.pages.map((p) => (
                  <CommandItem
                    key={p.name}
                    value={p.name.toLowerCase()}
                    onSelect={(value) => {
                      onPageChange(value);
                      setIsOpen(false);
                    }}
                    className={getProgressClass(getPageProgress(p, owned))}
                  >
                    {p.name}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
