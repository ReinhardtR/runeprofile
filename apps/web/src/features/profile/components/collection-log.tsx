import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Timer } from "lucide-react";
import React from "react";

import {
  COLLECTION_LOG_ITEMS,
  COLLECTION_LOG_ITEM_IDS,
  COLLECTION_LOG_TABS,
  COLLECTION_LOG_TO_CA_BOSS_MAP,
  COMBAT_ACHIEVEMENT_BOSSES,
  type KillCounts,
  getHiscoreKillCounts,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementsSmallIcon from "~/core/assets/icons/combat-achievements-small.png";
import { Card } from "~/features/profile/components/card";
import { DropRatesInfo } from "~/features/profile/components/drop-rates-info";
import { hiscoresQueryOptions } from "~/features/profile/components/hiscores";
import { RuneScapeScrollArea } from "~/features/profile/components/scroll-area";
import { ItemIcon } from "~/shared/components/item-icon";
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
import { Separator } from "~/shared/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import {
  cn,
  formatPersonalBest,
  formatRelativeTime,
  getCollectionLogRankIcon,
  numberWithDelimiter,
} from "~/shared/utils";

// Kept in sync with checkNewItemObtainedEvents in the API
// (apps/api/src/lib/activity-log/check-activity-events.ts): a sync batch is a
// "late clog init" — items imported wholesale rather than genuinely obtained —
// only when the profile had almost no items before it AND the batch itself is
// large. Both sides must use the same values so the displayed obtained dates
// match the activities the server actually recorded.
const LATE_CLOG_INIT_MIN_CURRENT_THRESHOLD = 10;
const LATE_CLOG_INIT_MAX_NEW_THRESHOLD = 10;

// Fewer items than this likely means the log was never opened with the plugin.
const MIN_ITEMS_FOR_LUCK = 10;

// Returns the timestamps of bulk collection log imports. A bulk sync writes
// every item in one transaction, so each distinct `createdAt` is one sync
// batch. Walking batches oldest-first reconstructs the API's per-update view
// (currentItems.length / itemUpdates.length) and flags a batch as an import
// only when the profile was near-empty before it — so a large catch-up sync on
// an established account is still treated as genuine obtains, not an import.
function getBulkImportTimestamps(items: Profile["items"]) {
  const batchSizeByCreatedAt = new Map<string, number>();
  for (const item of items) {
    if (!item.createdAt) continue;
    batchSizeByCreatedAt.set(
      item.createdAt,
      (batchSizeByCreatedAt.get(item.createdAt) ?? 0) + 1,
    );
  }

  const batches = [...batchSizeByCreatedAt.entries()].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );

  const bulkImportTimestamps = new Set<string>();
  let currentItemCount = 0;
  for (const [createdAt, batchSize] of batches) {
    const isLateClogInit =
      currentItemCount < LATE_CLOG_INIT_MIN_CURRENT_THRESHOLD &&
      batchSize > LATE_CLOG_INIT_MAX_NEW_THRESHOLD;
    if (isLateClogInit) {
      bulkImportTimestamps.add(createdAt);
    }
    currentItemCount += batchSize;
  }

  return bulkImportTimestamps;
}

export function CollectionLog({
  username,
  accountTypeId = 0,
  page,
  onPageChange,
  onNavigateToCaBoss,
  data,
  nonHiscoreKillCounts,
  personalBests = [],
  personalBestTables = [],
  mode = "single",
  itemDistribution,
  killCountDistribution,
}: {
  username?: string;
  accountTypeId?: number;
  page: string;
  onPageChange: (page: string) => void;
  onNavigateToCaBoss?: (bossName: string) => void;
  data: Profile["items"];
  nonHiscoreKillCounts?: Profile["nonHiscoreKillCounts"];
  personalBests?: Profile["personalBests"];
  personalBestTables?: Profile["personalBestTables"];
  mode?: "single" | "group";
  itemDistribution?: Map<number, { username: string; quantity: number }[]>;
  killCountDistribution?: Map<string, { username: string; count: number }[]>;
}) {
  const [isPageSelectOpen, setIsPageSelectOpen] = React.useState(false);

  const hiscoresQuery = useQuery({
    ...hiscoresQueryOptions({
      username: username || "",
      leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
    }),
    enabled: mode === "single" && !!username,
  });

  let currentTab = COLLECTION_LOG_TABS[0];
  let currentPage = currentTab.pages[0];

  for (const tab of COLLECTION_LOG_TABS) {
    const _currentPage = tab.pages.find(
      (p) => p.name.toLowerCase() === page.toLowerCase(),
    );
    if (_currentPage) {
      currentTab = tab;
      currentPage = _currentPage;
      break;
    }
  }

  // A bulk collection log sync writes every already-obtained item in a single
  // transaction, so they all share the exact same `createdAt`. Any item stamped
  // with such a shared instant is treated as imported (no date), while items
  // with their own timestamp are genuine obtains — regardless of whether they
  // landed before or after the bulk import. Group mode has no per-item date.
  const bulkImportTimestamps =
    mode === "single" ? getBulkImportTimestamps(data) : null;

  const items: {
    id: number;
    name: string;
    quantity: number;
    obtainedAt?: string;
  }[] = [];
  for (const id of COLLECTION_LOG_ITEM_IDS) {
    const itemData = data.find((i) => i.id === id);
    const name = COLLECTION_LOG_ITEMS[id] ?? "Unknown";
    const createdAt = itemData?.createdAt;
    const isGenuineObtain =
      !!createdAt &&
      !!bulkImportTimestamps &&
      !bulkImportTimestamps.has(createdAt);
    items.push({
      id,
      name,
      quantity: itemData?.quantity || 0,
      obtainedAt: isGenuineObtain ? createdAt : undefined,
    });
  }

  const currentPageObtainedCount = currentPage.items.filter(
    (itemId) => !!items.find((i) => i.id === itemId)?.quantity,
  ).length;
  const obtainedCount = items.filter((item) => item.quantity > 0).length;
  const itemsCount = items.length;

  const killCounts = React.useMemo(() => {
    // If we have kill count distribution (group mode), use that
    if (killCountDistribution) {
      return getHiscoreKillCounts(currentPage).map(([, kcLabel]) => {
        const distribution = killCountDistribution.get(kcLabel);
        if (!distribution) {
          return {
            label: kcLabel,
            count: -1,
            distribution: undefined,
          };
        }

        const totalCount = distribution.reduce((sum, entry) => {
          if (entry.count === -1) return sum;
          return sum + entry.count;
        }, 0);

        return {
          label: kcLabel,
          count: totalCount,
          distribution,
        };
      });
    }

    // Single player mode - use hiscores query, or what the plugin uploaded for
    // counts that aren't on the hiscores (left out when we don't have one)
    return (currentPage.counters ?? []).flatMap((counter) => {
      if (counter.type !== "kc") return [];

      if (!counter.hiscore) {
        const uploaded = nonHiscoreKillCounts?.find(
          (kc) => kc.page === currentPage.name && kc.label === counter.label,
        );
        return uploaded
          ? [
              {
                label: counter.label,
                count: uploaded.count,
                distribution: undefined,
              },
            ]
          : [];
      }

      const hiscoreEntry = hiscoresQuery.data?.activities.find(
        (activity) => activity.name === counter.hiscore,
      );

      let killCount;
      if (hiscoreEntry) {
        killCount = hiscoreEntry.score < 1 ? 0 : hiscoreEntry.score;
      } else {
        killCount = -1;
      }

      return [
        { label: counter.label, count: killCount, distribution: undefined },
      ];
    });
  }, [
    hiscoresQuery.data,
    currentPage,
    killCountDistribution,
    nonHiscoreKillCounts,
  ]);

  const pagePersonalBests = personalBests.filter(
    (pb) => pb.page === currentPage.name,
  );

  const pagePersonalBestTable = personalBestTables.find(
    (table) => table.page === currentPage.name,
  );

  // Without a synced log every item looks missing, and the player very dry.
  const isLogSynced = obtainedCount >= MIN_ITEMS_FOR_LUCK;
  // Unranked activities score below 1: the kill count exists but is unknown.
  const dropKillCounts = React.useMemo(
    () =>
      mode === "single" && isLogSynced
        ? new Map(
            hiscoresQuery.data?.activities
              .filter((activity) => activity.score > 0)
              .map((activity) => [activity.name, activity.score]),
          )
        : undefined,
    [hiscoresQuery.data, mode, isLogSynced],
  );

  const caBossName =
    COLLECTION_LOG_TO_CA_BOSS_MAP[currentPage.name] ?? currentPage.name;
  const hasCombatAchievements = (
    COMBAT_ACHIEVEMENT_BOSSES as readonly string[]
  ).includes(caBossName);

  return (
    <Card
      icon={getCollectionLogRankIcon(obtainedCount)}
      className="max-lg:flex max-lg:flex-col max-lg:h-auto max-lg:min-h-[353px] lg:w-full lg:h-[480px]"
    >
      <div
        className={cn(
          "absolute inset-x-0 -top-[14px] left-[140px] mx-auto w-24 font-runescape text-lg font-bold solid-text-shadow",
          {
            "text-osrs-green": obtainedCount === itemsCount,
            "text-osrs-orange": obtainedCount !== itemsCount,
            "text-osrs-red": obtainedCount === 0,
          },
        )}
      >
        {obtainedCount} / {itemsCount}
      </div>

      {/* desktop */}
      <div className="hidden lg:flex h-full w-full flex-col px-0.5 pt-0.5 font-runescape text-osrs-orange">
        <ToggleGroup.Root
          type="single"
          defaultValue={currentTab.name}
          onValueChange={(tabName) => {
            const tab = COLLECTION_LOG_TABS.find((t) => t.name === tabName);
            if (tab) {
              onPageChange(tab.pages[0].name);
            }
          }}
          className="flex md:space-x-1"
        >
          {COLLECTION_LOG_TABS.map((t) => (
            <ToggleGroup.Item
              key={t.name}
              value={t.name}
              className={cn(
                "box-border max-w-[25%] flex-1 truncate rounded-t-md border-x border-b-0 border-t-2 border-osrs-border bg-osrs-tab px-2 text-center text-[20px] outline-0 solid-text-shadow cursor-pointer hover:bg-osrs-tab-selected/10",
                currentTab.name === t.name && "bg-osrs-tab-selected",
              )}
            >
              {t.name}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <div className="h-full overflow-y-hidden">
          <div className="flex h-full flex-col sm:flex-row">
            <div className="h-full">
              <ToggleGroup.Root
                type="single"
                value={page.toLowerCase()}
                onValueChange={(value) => {
                  if (!value) return;
                  onPageChange(value);
                }}
                className="flex min-h-[100px] w-full border-t-2 border-osrs-border sm:h-full sm:w-[260px]"
              >
                <RuneScapeScrollArea
                  key={currentTab.name} // update on tab change
                  contentClassName="flex flex-col"
                >
                  {currentTab.pages.map((page) => {
                    const pageObtainedCount = page.items.filter(
                      (itemId) =>
                        !!items.find((i) => i.id === itemId)?.quantity,
                    ).length;

                    const isCompleted = page.items.length === pageObtainedCount;
                    const isNothingObtained = pageObtainedCount === 0;

                    return (
                      <ToggleGroup.Item
                        key={page.name}
                        value={page.name.toLowerCase()}
                        className={cn(
                          "px-1 text-start text-[20px] solid-text-shadow hover:bg-white/20 cursor-pointer",
                          {
                            "text-osrs-green": isCompleted,
                            "text-osrs-red": isNothingObtained,
                          },
                          page.name === currentPage.name
                            ? "bg-white/15"
                            : "odd:bg-white/5",
                        )}
                      >
                        {page.name}
                      </ToggleGroup.Item>
                    );
                  })}
                </RuneScapeScrollArea>
              </ToggleGroup.Root>
            </div>

            <div className="flex-1">
              <div className="flex h-full flex-col">
                <div className="relative w-full border-2 border-osrs-border p-1">
                  <p className="text-2xl font-bold leading-none solid-text-shadow">
                    {currentPage.name}
                  </p>
                  {hasCombatAchievements && onNavigateToCaBoss && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={() => onNavigateToCaBoss(caBossName)}
                          className="runescape-corners-border absolute right-1 top-1 flex items-center justify-center h-7 w-16 bg-white/5 hover:brightness-90 transition-colors cursor-pointer"
                        >
                          <img
                            src={CombatAchievementsSmallIcon}
                            alt="Combat Achievements"
                            className="size-5"
                          />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>View Combat Achievements</TooltipContent>
                    </Tooltip>
                  )}
                  <CollectionLogPageKillCounts killCounts={killCounts} />
                  <CollectionLogPagePersonalBests
                    personalBests={pagePersonalBests.filter((pb) => !pb.extra)}
                  />
                  <div className="flex items-center justify-between">
                    <CollectionLogPageObtainedCount
                      obtainedCount={currentPageObtainedCount}
                      totalCount={currentPage.items.length}
                    />
                    <CollectionLogExtraPersonalBests
                      key={currentPage.name}
                      personalBests={pagePersonalBests.filter((pb) => pb.extra)}
                      table={pagePersonalBestTable}
                    />
                  </div>
                </div>
                <RuneScapeScrollArea
                  key={currentPage.name} // update on page change
                  className="h-[100px] sm:h-full"
                  contentClassName="grid grid-cols-6 justify-items-center items-start content-start p-1"
                >
                  {currentPage.items.map((id) => {
                    const item = items.find((i) => i.id === id);
                    const distribution = itemDistribution?.get(id);
                    return item ? (
                      <CollectionLogItem
                        key={id}
                        id={item.id}
                        name={item.name}
                        quantity={item.quantity}
                        distribution={distribution}
                        obtainedAt={item.obtainedAt}
                        killCounts={dropKillCounts}
                      />
                    ) : null;
                  })}
                </RuneScapeScrollArea>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* mobile */}
      <div className="flex lg:hidden flex-col font-runescape text-osrs-orange px-1.5 pt-2 pb-1 flex-1">
        <Popover open={isPageSelectOpen} onOpenChange={setIsPageSelectOpen}>
          <PopoverTrigger className="runescape-corners-border font-bold bg-white/5 flex flex-row items-center justify-center text-lg">
            <span className="truncate">{currentPage.name}</span>
            <ChevronDown className="size-6 stroke-2 ml-1" />
          </PopoverTrigger>
          <PopoverContent className="w-[240px]">
            <Command>
              <CommandInput placeholder="Search page..." />
              <CommandList>
                <CommandEmpty>No page found.</CommandEmpty>
                {COLLECTION_LOG_TABS.map((tab) => (
                  <CommandGroup heading={tab.name} key={tab.name}>
                    {tab.pages.map((page) => {
                      const pageObtainedCount = page.items.filter(
                        (itemId) =>
                          !!items.find((i) => i.id === itemId)?.quantity,
                      ).length;

                      const isCompleted =
                        page.items.length === pageObtainedCount;
                      const isNothingObtained = pageObtainedCount === 0;

                      return (
                        <CommandItem
                          key={page.name}
                          value={page.name.toLowerCase()}
                          onSelect={(value) => {
                            if (!value) return;
                            onPageChange(value);
                            setIsPageSelectOpen(false);
                          }}
                          className={cn({
                            "text-osrs-green": isCompleted,
                            "text-osrs-red": isNothingObtained,
                          })}
                        >
                          {page.name}
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        <div className="rounded-xs border-2 border-osrs-dark-border p-1">
          <CollectionLogPageKillCounts killCounts={killCounts} />
          <CollectionLogPagePersonalBests
            personalBests={pagePersonalBests.filter((pb) => !pb.extra)}
          />
          <div className="flex items-center justify-between">
            <CollectionLogPageObtainedCount
              obtainedCount={currentPageObtainedCount}
              totalCount={currentPage.items.length}
            />
            <CollectionLogExtraPersonalBests
              key={currentPage.name}
              personalBests={pagePersonalBests.filter((pb) => pb.extra)}
              table={pagePersonalBestTable}
            />
          </div>
        </div>
        <RuneScapeScrollArea
          key={currentPage.name} // update on page change
          className="shrink-0 basis-[160px] border-2 border-osrs-dark-border border-t-1"
          contentClassName="grid grid-cols-3"
        >
          {currentPage.items.map((id) => {
            const item = items.find((i) => i.id === id);
            const distribution = itemDistribution?.get(id);
            return item ? (
              <CollectionLogItem
                key={id}
                id={item.id}
                name={item.name}
                quantity={item.quantity}
                distribution={distribution}
                obtainedAt={item.obtainedAt}
                killCounts={dropKillCounts}
              />
            ) : null;
          })}
        </RuneScapeScrollArea>
      </div>
    </Card>
  );
}

function CollectionLogItem({
  id,
  name,
  quantity,
  distribution,
  obtainedAt,
  killCounts,
  className,
}: {
  id: number;
  name: string;
  quantity: number;
  distribution?: { username: string; quantity: number }[];
  obtainedAt?: string;
  killCounts?: KillCounts;
  className?: string;
}) {
  const wikiUrlName = name.replaceAll(" ", "_");

  const obtainedLabel = obtainedAt ? (
    <p className="text-xs text-muted-foreground mt-1">
      Obtained {formatRelativeTime(obtainedAt)}
    </p>
  ) : null;
  const dropRates = (
    <DropRatesInfo itemId={id} quantity={quantity} killCounts={killCounts} />
  );

  const tooltipContent = distribution ? (
    <div className="flex flex-col min-w-[160px]">
      <div className="flex flex-row items-center justify-between text-sm gap-x-6">
        <span className="font-semibold text-secondary-foreground">{name}</span>
        <span className="font-semibold text-secondary-foreground">
          {quantity}
        </span>
      </div>
      <Separator className="my-1" />
      {distribution.map((entry, index) => (
        <React.Fragment key={entry.username}>
          {index > 0 && <Separator className="my-1" />}
          <div className="flex flex-row items-center justify-between text-sm gap-x-6">
            <span className="font-semibold text-foreground">
              {entry.username}
            </span>
            <span className="font-semibold text-secondary-foreground">
              {entry.quantity}
            </span>
          </div>
        </React.Fragment>
      ))}
      {obtainedLabel && (
        <>
          <Separator className="my-1" />
          {obtainedLabel}
        </>
      )}
      {dropRates}
    </div>
  ) : (
    <div>
      <p className="font-semibold text-sm">{name}</p>
      {obtainedLabel}
      {dropRates}
    </div>
  );

  return (
    <Tooltip>
      <TooltipTrigger>
        <div
          className={cn(
            "relative flex flex-row items-center justify-center",
            className,
          )}
        >
          {quantity > 1 && (
            <p className="absolute top-0 left-0 z-20 text-osrs-yellow text-lg solid-text-shadow">
              {quantity}
            </p>
          )}
          <a
            href={`https://oldschool.runescape.wiki/w/${wikiUrlName}`}
            target="_blank"
            rel="noreferrer"
          >
            <ItemIcon
              id={id}
              alt={name}
              size={54}
              className={cn("z-10 drop-shadow-2xl", !quantity && "opacity-30")}
            />
          </a>
        </div>
      </TooltipTrigger>
      <TooltipContent>{tooltipContent}</TooltipContent>
    </Tooltip>
  );
}

function CollectionLogPageObtainedCount(props: {
  obtainedCount: number;
  totalCount: number;
}) {
  return (
    <p className="text-xl leading-none solid-text-shadow">
      Obtained:{" "}
      <span
        className={cn({
          "text-osrs-green": props.obtainedCount === props.totalCount,
          "text-osrs-yellow": props.obtainedCount !== props.totalCount,
          "text-osrs-red": props.obtainedCount === 0,
        })}
      >
        {props.obtainedCount}/{props.totalCount}
      </span>
    </p>
  );
}

function CollectionLogPageKillCounts(props: {
  killCounts: {
    label: string;
    count: number;
    distribution?: { username: string; count: number }[];
  }[];
}) {
  return props.killCounts.map((kc) => {
    const content = (
      <span className={cn(kc.count < 0 ? "text-osrs-gray" : "text-osrs-white")}>
        {kc.count < 0 ? "?" : numberWithDelimiter(kc.count)}
      </span>
    );

    if (kc.distribution) {
      return (
        <Tooltip key={kc.label}>
          <TooltipTrigger asChild>
            <p className="text-xl leading-none solid-text-shadow cursor-default">
              {kc.label}: {content}
            </p>
          </TooltipTrigger>
          <TooltipContent>
            <div className="flex flex-col min-w-[160px]">
              <div className="flex flex-row gap-x-6 items-center justify-between text-sm">
                <span className="font-semibold text-secondary-foreground">
                  {kc.label}
                </span>
                <span className="font-semibold text-secondary-foreground">
                  {kc.count < 0 ? "?" : numberWithDelimiter(kc.count)}
                </span>
              </div>
              <Separator className="my-1" />
              {kc.distribution.map((entry, index) => (
                <React.Fragment key={entry.username}>
                  {index > 0 && <Separator className="my-1" />}
                  <div className="flex flex-row items-center gap-x-6 justify-between text-sm">
                    <span className="font-semibold text-foreground">
                      {entry.username}
                    </span>
                    <span className="font-semibold text-secondary-foreground">
                      {entry.count === -1
                        ? "?"
                        : numberWithDelimiter(entry.count)}
                    </span>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </TooltipContent>
        </Tooltip>
      );
    }

    return (
      <p key={kc.label} className="text-xl leading-none solid-text-shadow">
        {kc.label}: {content}
      </p>
    );
  });
}

function CollectionLogPagePersonalBests(props: {
  personalBests: Profile["personalBests"];
}) {
  return props.personalBests.map((pb) => (
    <p key={pb.label} className="text-xl leading-none solid-text-shadow">
      {pb.label}:{" "}
      <span className="text-osrs-white">{formatPersonalBest(pb.seconds)}</span>
    </p>
  ));
}

/** Personal bests the in-game page doesn't show, tucked behind a button. */
function CollectionLogExtraPersonalBests(props: {
  personalBests: Profile["personalBests"];
  table?: Profile["personalBestTables"][number];
}) {
  if (props.personalBests.length === 0 && !props.table) return null;

  return (
    <Popover>
      <PopoverTrigger
        aria-label="PBs: show personal bests"
        className="flex h-5 items-center gap-x-1 px-1 text-xl leading-none solid-text-shadow bg-white/5 hover:bg-white/20 cursor-pointer"
      >
        <Timer className="size-4" />
        PBs
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-auto p-2 font-runescape text-osrs-orange"
      >
        <CollectionLogPagePersonalBests personalBests={props.personalBests} />
        {props.table && <PersonalBestTable table={props.table} />}
      </PopoverContent>
    </Popover>
  );
}

function PersonalBestTable({
  table,
}: {
  table: Profile["personalBestTables"][number];
}) {
  return (
    <table className="text-xl leading-none solid-text-shadow">
      {table.columns.some((label) => label) && (
        <thead>
          <tr>
            <th />
            {table.columns.map((label) => (
              <th key={label} className="pl-4 text-right font-normal">
                {label}
              </th>
            ))}
          </tr>
        </thead>
      )}
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.label}>
            <th className="text-left font-normal whitespace-nowrap">
              {row.label}
            </th>
            {row.seconds.map((seconds, i) => (
              <td
                key={table.columns[i]}
                className={cn(
                  "pl-4 text-right",
                  seconds === null ? "text-osrs-gray" : "text-osrs-white",
                )}
              >
                {seconds === null ? "-" : formatPersonalBest(seconds)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
