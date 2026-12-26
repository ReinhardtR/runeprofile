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
  type KillCounts as DropKillCounts,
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
import {
  ExtraPersonalBests,
  PersonalBests,
} from "~/features/profile/components/collection-log/personal-bests";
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

/** Fewer items than this likely means the log was never synced. */
const MIN_ITEMS_FOR_LUCK = 10;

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
  nonHiscoreKillCounts,
  personalBests,
  personalBestTables,
  ...props
}: CollectionLogBaseProps & {
  username: string;
  accountTypeId: number;
  nonHiscoreKillCounts?: Profile["nonHiscoreKillCounts"];
  personalBests: Profile["personalBests"];
  personalBestTables: Profile["personalBestTables"];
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

  const killCounts = (page.counters ?? []).flatMap(
    ({ type, hiscore, label }) => {
      if (type !== "kc") return [];
      if (hiscore) {
        const entry = hiscores?.activities.find((a) => a.name === hiscore);
        return [{ label, count: entry ? Math.max(entry.score, 0) : null }];
      }
      // Not on the hiscores: what the plugin uploaded, or left out without one.
      return (nonHiscoreKillCounts ?? []).filter(
        (kc) => kc.page === page.name && kc.label === label,
      );
    },
  );

  // Without a synced log every item looks missing, and the player very dry.
  const isLogSynced = owned.size >= MIN_ITEMS_FOR_LUCK;
  const luckKillCounts = React.useMemo(
    () =>
      isLogSynced
        ? new Map(
            hiscores?.activities
              // Unranked: there is a kill count, but we don't know it.
              .filter((activity) => activity.score > 0)
              .map((activity) => [activity.name, activity.score]),
          )
        : undefined,
    [hiscores, isLogSynced],
  );

  return (
    <CollectionLogPanel
      {...props}
      owned={owned}
      killCounts={killCounts}
      luckKillCounts={luckKillCounts}
      personalBests={personalBests.filter((pb) => pb.page === page.name)}
      personalBestTable={personalBestTables.find(
        (table) => table.page === page.name,
      )}
    />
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
  luckKillCounts,
  personalBests = [],
  personalBestTable,
  getShares,
  onViewCombatAchievements,
  className,
}: CollectionLogBaseProps & {
  owned: Map<number, OwnedItem>;
  killCounts: KillCount[];
  luckKillCounts?: DropKillCounts;
  personalBests?: Profile["personalBests"];
  personalBestTable?: Profile["personalBestTables"][number];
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
      className={cn(
        "@container text-osrs-orange max-lg:flex max-lg:h-auto max-lg:min-h-[353px] lg:h-[480px] lg:w-full",
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col px-1.5 lg:h-full pb-1 pt-2 @xl:px-0.5 @xl:pb-0 @xl:pt-0.5">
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
        <div className="flex min-h-0 flex-1 border-2 border-osrs-dark-border @xl:border-x-0 @xl:border-b-0 @xl:border-osrs-border">
          <PageList
            // Remounted per tab, so a new tab starts scrolled to the top.
            key={tab.name}
            tab={tab}
            page={page}
            owned={owned}
            onPageChange={onPageChange}
            className="hidden w-[260px] shrink-0 @xl:flex"
          />
          <div className="flex min-w-0 flex-1 flex-col @xl:border-l-2 @xl:border-osrs-border">
            <header className="relative border-b-2 border-osrs-dark-border p-1 text-xl leading-none @xl:border-osrs-border">
              <h3 className="hidden text-2xl font-bold leading-none @xl:block">
                {page.name}
              </h3>
              <KillCounts killCounts={killCounts} />
              <PersonalBests
                personalBests={personalBests.filter((pb) => !pb.extra)}
              />
              <div className="flex items-center justify-between">
                <p>
                  Obtained:{" "}
                  <span
                    className={getProgressClass(progress) ?? "text-osrs-yellow"}
                  >
                    {progress.obtained}/{progress.total}
                  </span>
                </p>
                <ExtraPersonalBests
                  key={page.name}
                  personalBests={personalBests.filter((pb) => pb.extra)}
                  table={personalBestTable}
                />
              </div>
              {hasCombatAchievements && onViewCombatAchievements && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={`View ${caBossName} combat achievements`}
                      onClick={() => onViewCombatAchievements(caBossName)}
                      className="osrs-plate absolute right-1 top-1 hidden h-7 w-16 cursor-pointer items-center justify-center @xl:flex"
                    >
                      <img
                        src={CombatAchievementsIcon}
                        alt=""
                        className="size-5 max-w-none"
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>View Combat Achievements</TooltipContent>
                </Tooltip>
              )}
            </header>
            <ScrollArea
              key={page.name}
              className="min-h-0 max-lg:shrink-0 max-lg:basis-[160px]"
              contentClassName="grid grid-cols-3 content-start justify-items-center p-1 @xl:grid-cols-6"
            >
              {page.items.map((id) => (
                <LogItem
                  key={id}
                  id={id}
                  owned={owned.get(id)}
                  shares={getShares?.(id)}
                  killCounts={luckKillCounts}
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
      className={cn("gap-x-1", className)}
    >
      {COLLECTION_LOG_TABS.map(({ name }) => (
        <ToggleGroup.Item
          key={name}
          value={name}
          className="flex-1 cursor-pointer truncate rounded-t-md border-x border-t-2 border-osrs-border bg-osrs-tab px-2 text-center text-[20px] outline-none hover:bg-osrs-tab-selected/60 focus-visible:text-osrs-white data-[state=on]:bg-osrs-tab-selected"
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
              "shrink-0 cursor-pointer truncate px-1 text-start text-[20px] outline-none odd:bg-white/5 hover:bg-white/20 focus-visible:bg-white/20 data-[state=on]:bg-white/15",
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
          "osrs-plate flex w-full shrink-0 cursor-pointer items-center justify-center text-lg font-bold",
          className,
        )}
      >
        <span className="truncate">{page.name}</span>
        <ChevronDown className="ml-1 size-6" />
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
