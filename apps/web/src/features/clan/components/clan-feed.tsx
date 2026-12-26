import { useInfiniteQuery } from "@tanstack/react-query";
import React from "react";

import {
  ActivityEventType,
  type ActivityEventTypeValue,
  COLLECTION_LOG_ITEMS,
} from "@runeprofile/runescape";

import { PlayerName } from "~/features/clan/components/player-name";
import {
  ClanActivityEvent,
  clanFeedQueryOptions,
} from "~/features/clan/queries";
import {
  Highlight,
  StripCell,
  StripEntry,
  describeActivity,
} from "~/features/profile/components/activity-strip";
import { ItemIcon } from "~/shared/components/item-icon";
import { Button } from "~/shared/components/ui/button";
import { Skeleton } from "~/shared/components/ui/skeleton";
import {
  cn,
  formatDate,
  formatRelativeTime,
  numberWithAbbreviation,
  numberWithDelimiter,
  parseAsUTC,
  wikiUrl,
} from "~/shared/utils";

export const FEED_FILTERS = {
  log: {
    label: "Log",
    types: [
      ActivityEventType.NEW_ITEM_OBTAINED,
      ActivityEventType.PET_OBTAINED,
    ],
  },
  drops: { label: "Drops", types: [ActivityEventType.VALUABLE_DROP] },
  levels: {
    label: "Levels",
    types: [
      ActivityEventType.LEVEL_UP,
      ActivityEventType.XP_MILESTONE,
      ActivityEventType.MAXED,
    ],
  },
  combat: {
    label: "Combat",
    types: [
      ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED,
      ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED,
      ActivityEventType.KC_MILESTONE,
    ],
  },
  quests: {
    label: "Quests",
    types: [
      ActivityEventType.QUEST_COMPLETED,
      ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED,
    ],
  },
} satisfies Record<string, { label: string; types: ActivityEventTypeValue[] }>;
export type FeedFilter = keyof typeof FEED_FILTERS;

/** Things of the same kind stand together, in this order. */
const KIND_ORDER: ActivityEventTypeValue[] = Object.values(
  FEED_FILTERS,
).flatMap((filter) => filter.types);

/** Up to this many things are named; more become a strip of icons. */
const MAX_NAMED = 2;
const MAX_ICONS = 11;

/** What the clan did: a card per day, in it a row per player. */
export function ClanFeed({
  name,
  filter,
}: {
  name: string;
  filter: FeedFilter | undefined;
}) {
  const {
    data,
    isError,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
    fetchNextPage,
  } = useInfiniteQuery(
    clanFeedQueryOptions({
      name,
      activityTypes: filter && FEED_FILTERS[filter].types,
    }),
  );

  if (isError && !data)
    return <Notice>Couldn't load the activity. Try again in a bit.</Notice>;
  if (!data) return <ClanFeedSkeleton />;

  const events = data.pages
    .flatMap((page) => page.activities)
    // Leaves out a legacy type that isn't shown anywhere.
    .filter((event) => KIND_ORDER.includes(event.type));
  if (events.length === 0 && !hasNextPage)
    return <Notice>Nothing here yet.</Notice>;

  return (
    <>
      {[...groupBy(events, (event) => dayLabel(event.createdAt))].map(
        ([day, dayEvents]) => (
          <section key={day} className="mb-6">
            <h3 className="mb-2 text-xs text-muted-foreground">{day}</h3>
            <div className="divide-y divide-border/60 rounded-md border bg-card">
              {[...groupBy(dayEvents, (event) => event.account.username)].map(
                ([username, playerEvents]) => (
                  <PlayerDay key={username} events={playerEvents} />
                ),
              )}
            </div>
          </section>
        ),
      )}
      {hasNextPage && (
        <Button
          variant="outline"
          className="w-full"
          disabled={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          {isFetchingNextPage
            ? "Loading..."
            : isFetchNextPageError
              ? "Couldn't load more. Try again"
              : "Show more"}
        </Button>
      )}
    </>
  );
}

export const ClanFeedSkeleton = () => (
  <div>
    <Skeleton className="mb-2 h-4 w-32" />
    <div className="divide-y divide-border/60 rounded-md border bg-card">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex h-[60px] items-center gap-x-6 px-4">
          <Skeleton className="h-5 w-32 sm:mr-24" />
          <Skeleton className="size-9 max-sm:ml-auto" />
        </div>
      ))}
    </div>
  </div>
);

const Notice = ({ children }: { children: React.ReactNode }) => (
  <p className="py-16 text-center text-sm text-muted-foreground">{children}</p>
);

/** Who on the left, everything they did that day on the right. */
function PlayerDay({ events }: { events: ClanActivityEvent[] }) {
  const [isExpanded, setIsExpanded] = React.useState(false);
  const { account, createdAt } = events[0]!;
  const entries = describeDay(events);
  if (entries.length === 0) return null;

  const shown =
    isExpanded || entries.length <= MAX_ICONS
      ? entries
      : entries.slice(0, MAX_ICONS - 1);
  const time = (
    <time
      className="shrink-0 whitespace-nowrap text-xs text-muted-foreground"
      title={formatDate(createdAt)}
    >
      {formatRelativeTime(createdAt)}
    </time>
  );

  return (
    <div className="flex min-h-[60px] items-center gap-x-6 gap-y-1.5 px-4 py-2 max-sm:flex-col max-sm:items-stretch">
      <div className="flex shrink-0 items-center justify-between sm:w-56">
        <PlayerName
          username={account.username}
          perks={account.perks}
          accountType={account.accountType}
          rankIcon={account.clanIcon}
          className="max-w-full text-xl"
        />
        <span className="sm:hidden">{time}</span>
      </div>
      {entries.length <= MAX_NAMED ? (
        <ul className="grid flex-1 gap-x-6 gap-y-1 font-runescape text-lg leading-tight text-osrs-light-gray sm:grid-cols-2">
          {entries.map((entry) => (
            <li
              key={entry.id}
              className={cn(
                "flex items-center gap-x-3",
                entries.length === 1 && "sm:col-span-2",
              )}
            >
              <span className="flex w-[46px] shrink-0 justify-center drop-shadow-solid-sm">
                {entry.icon}
              </span>
              {entry.href ? (
                <a
                  href={entry.href}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline"
                >
                  {entry.summary}
                </a>
              ) : (
                <span>{entry.summary}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-1 flex-wrap items-center gap-x-1.5 gap-y-1 font-runescape solid-text-shadow">
          {shown.map(({ id, ...entry }) => (
            <li key={id} className="flex min-w-[46px] justify-center">
              <StripCell {...entry} />
            </li>
          ))}
          {shown.length < entries.length && (
            <li>
              <button
                type="button"
                aria-label={`Show ${entries.length - shown.length} more`}
                onClick={() => setIsExpanded(true)}
                className="h-9 min-w-[46px] cursor-pointer text-lg text-osrs-yellow hover:brightness-125"
              >
                +{entries.length - shown.length}
              </button>
            </li>
          )}
        </ul>
      )}
      <span className="max-sm:hidden">{time}</span>
    </div>
  );
}

type FeedEntry = StripEntry & { id: string; createdAt: string };

/**
 * One drop can be a log slot, a pet and a big drop at once. It is shown as one
 * thing: a first pet as the pet, anything else as the log slot with its value.
 */
function describeDay(events: ClanActivityEvent[]): FeedEntry[] {
  const pets = new Set<number>();
  for (const event of events)
    if (event.type === "pet_obtained") pets.add(event.data.itemId);

  /** Worth of each new log slot, by event id. */
  const slotValues = new Map<string, number>();
  const mergedDrops = new Set<string>();
  for (const slot of events) {
    if (slot.type !== "new_item_obtained") continue;
    // Events are newest first, and an item's first drop is what filled its slot.
    const drop = events.findLast(
      (event) =>
        event.type === "valuable_drop" &&
        event.data.itemId === slot.data.itemId,
    );
    if (drop?.type !== "valuable_drop") continue;
    slotValues.set(slot.id, drop.data.value);
    mergedDrops.add(drop.id);
  }

  return events
    .filter(
      (event) =>
        !mergedDrops.has(event.id) &&
        !(event.type === "new_item_obtained" && pets.has(event.data.itemId)),
    )
    .sort((a, b) => KIND_ORDER.indexOf(a.type) - KIND_ORDER.indexOf(b.type))
    .flatMap((event) => {
      const { id, createdAt } = event;
      const entry =
        event.type === "new_item_obtained"
          ? describeSlot(event.data.itemId, slotValues.get(id))
          : describeActivity(event);
      return entry ? [{ ...entry, id, createdAt }] : [];
    });
}

function describeSlot(itemId: number, value: number | undefined): StripEntry {
  const name = COLLECTION_LOG_ITEMS[itemId] ?? "Unknown";
  return {
    icon: <ItemIcon id={itemId} alt="" size={36} />,
    label: value && numberWithAbbreviation(value),
    summary: (
      <>
        Obtained <Highlight>{name}</Highlight>
        {value && (
          <>
            {" "}
            worth <Highlight>{numberWithDelimiter(value)}&nbsp;gp</Highlight>
          </>
        )}
      </>
    ),
    href: wikiUrl(name),
  };
}

function groupBy<T>(list: T[], getKey: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const key = getKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

const dayLabel = (date: string) =>
  parseAsUTC(date).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
