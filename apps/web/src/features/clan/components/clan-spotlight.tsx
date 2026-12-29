import { useHydrated } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { Clock, LoaderCircle } from "lucide-react";
import React from "react";

import { COLLECTION_LOG_ITEMS } from "@runeprofile/runescape";

import {
  ClanBranding,
  ClanLinkList,
} from "~/features/clan/components/clan-branding";
import { PlayerName } from "~/features/clan/components/player-name";
import { Clan, ClanMember, ClanMoment } from "~/features/clan/queries";
import {
  PlayerModel,
  isAnimatingAtom,
  preloadPlayerModel,
} from "~/features/profile/components/character/player-scene";
import { ItemIcon } from "~/shared/components/item-icon";
import { Skeleton } from "~/shared/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { WikiLink } from "~/shared/components/wiki-link";
import {
  cn,
  itemIconUrl,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

type HighlightItem = { id: number; name: string; value?: string };

type Highlight = {
  title: string;
  member: Pick<ClanMember, "username" | "accountType" | "perks"> & {
    clan: Pick<ClanMember["clan"], "icon" | "title">;
  };
  icon?: string;
  value?: string;
  detail?: React.ReactNode;
  /** The detail as plain text, for the strip when there is no value. */
  short?: string;
  /** Everything it was won with, best first. */
  items?: HighlightItem[];
};

/** The clan's standouts of the last 7 days: one player large, the rest to pick from. */
export function ClanSpotlight({
  name,
  clan,
  moments,
  branding,
  heading: Heading = "h1",
}: {
  name: string;
  /** Left out while it is loading. */
  clan: Pick<Clan, "name" | "total" | "members"> | undefined;
  /** Left out while they are loading. Without any, the leaders are shown. */
  moments: ClanMoment[] | undefined;
  /** What the owner added, if they did. */
  branding?: ClanBranding;
  heading?: "h1" | "h3";
}) {
  // The moments can arrive between the server's render and the browser's first,
  // which have to be the same.
  const isPending = !useHydrated() || !clan || !moments;
  const isAnimating = useAtomValue(isAnimatingAtom);
  const [selected, setSelected] = React.useState(0);

  const weekly = moments?.flatMap((moment) => toHighlight(moment) ?? []) ?? [];
  const isQuiet = !isPending && weekly.length === 0;
  const highlights = isPending
    ? []
    : isQuiet
      ? clan.members.map(toLeader)
      : weekly;
  const current = highlights[selected] ?? highlights[0];

  // Reported by the scene itself, so there is no endless spinner in a browser
  // that can't draw it.
  const [isModelLoading, setIsModelLoading] = React.useState(false);

  return (
    <section className="@container relative isolate overflow-hidden rounded-lg border bg-card">
      <Background bannerUrl={branding?.bannerUrl} />

      <div className="relative h-[440px] @4xl:h-[420px]">
        {(isPending || isModelLoading) && (
          <LoaderCircle
            aria-label="Loading player"
            className="absolute inset-0 m-auto size-6 animate-spin text-muted-foreground"
          />
        )}
        <div className="absolute inset-0">
          {current && (
            <PlayerModel
              username={current.member.username}
              isAnimating={isAnimating}
              framing="stage"
              onLoadingChange={setIsModelLoading}
              backdrop={current.member.perks?.backdrop}
            />
          )}
        </div>

        <div className="absolute inset-x-6 top-6 flex items-start gap-x-4">
          {branding?.logoUrl && (
            <img
              src={branding.logoUrl}
              alt=""
              className="size-16 shrink-0 rounded-md object-cover shadow-md"
            />
          )}
          <div className="min-w-0">
            <Heading className="text-3xl font-bold leading-tight text-secondary-foreground [text-shadow:0_1px_6px_rgb(0_0_0/0.6)]">
              {clan?.name ?? name}
            </Heading>
            {clan ? (
              <p className="text-sm text-foreground/80 [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]">
                {clan.total} {clan.total === 1 ? "member" : "members"}
              </p>
            ) : (
              <Skeleton className="h-5 w-20" />
            )}
            {branding && <ClanLinkList links={branding.links} />}
          </div>
        </div>

        {current && <Story highlight={current} />}

        {current && !isQuiet && (
          <p
            // The list below has it as its name.
            aria-hidden
            className={cn(
              "absolute bottom-2.5 right-2.5 flex items-center gap-x-1.5 rounded-md px-2 py-1 text-xs text-foreground/80",
              branding?.bannerUrl && "bg-black/60",
            )}
          >
            <Clock className="size-3.5" />
            Last 7 days
          </p>
        )}
      </div>

      <ul
        aria-label={isQuiet ? "Clan leadership" : "Last 7 days"}
        className={cn(
          "relative flex flex-wrap",
          branding?.bannerUrl ? "bg-black/80" : "border-t",
        )}
      >
        {isPending &&
          Array.from({ length: 5 }, (_, index) => (
            <li key={index} className={cn(CELL_CLASS, "flex-col gap-y-3")}>
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-5 w-32" />
            </li>
          ))}
        {highlights.map((highlight, index) => (
          <HighlightCell
            key={index}
            highlight={highlight}
            isSelected={highlight === current}
            onSelect={() => setSelected(index)}
          />
        ))}
      </ul>
    </section>
  );
}

/** The clan's banner, or a soft light behind the player without one. */
function Background({ bannerUrl }: { bannerUrl: string | undefined }) {
  if (!bannerUrl)
    return (
      <div className="absolute inset-x-0 top-0 h-[440px] bg-[radial-gradient(ellipse_at_50%_60%,rgb(255_255_255/0.07),transparent_60%)] @4xl:h-[420px]" />
    );
  return (
    <div className="absolute inset-0">
      <img src={bannerUrl} alt="" className="size-full object-cover" />
      {/* Keeps the text readable on any picture: along the left, and more so in
          the corner with the smallest letters. */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(0_0_0/0.7),rgb(0_0_0/0.15)_50%,rgb(0_0_0/0.25))]" />
      <div className="absolute inset-x-0 top-0 h-[440px] bg-[radial-gradient(ellipse_420px_260px_at_bottom_left,rgb(0_0_0/0.8),rgb(0_0_0/0.55)_45%,transparent)] @4xl:h-[420px]" />
    </div>
  );
}

const MAX_STORY_ICONS = 7;

/** What the player on the stage did. */
const Story = ({
  highlight: { title, member, icon, value, detail, items },
}: {
  highlight: Highlight;
}) => (
  <div className="absolute bottom-6 left-6 max-w-[55%] @4xl:max-w-[290px]">
    <p className="text-xs font-medium text-foreground/80">{title}</p>
    <HighlightName member={member} className="mt-1 text-2xl" />
    {(value || detail) && (
      <div className="mt-3 flex items-center gap-x-3 font-runescape text-lg leading-tight solid-text-shadow">
        {icon && !items && (
          <PixelIcon
            src={icon}
            className="size-9 shrink-0 drop-shadow-solid-sm"
          />
        )}
        <div>
          {value && <p className="text-osrs-yellow">{value}</p>}
          {detail && <p className="text-osrs-white">{detail}</p>}
        </div>
      </div>
    )}
    {items && (
      <ItemsTooltip items={items} opensOnClick>
        <button
          type="button"
          aria-label="Show the items"
          className="mt-2 cursor-pointer flex flex-wrap items-center gap-1.5 text-left"
        >
          {items.slice(0, MAX_STORY_ICONS).map(({ id }, index) => (
            <ItemIcon
              key={index}
              id={id}
              alt=""
              size={28}
              className="drop-shadow-solid-sm"
            />
          ))}
          {items.length > MAX_STORY_ICONS && (
            <span className="font-runescape text-lg text-osrs-yellow solid-text-shadow">
              +{items.length - MAX_STORY_ICONS}
            </span>
          )}
        </button>
      </ItemsTooltip>
    )}
  </div>
);

const CELL_CLASS =
  "relative flex min-w-0 grow basis-1/2 px-2.5 py-3.5 @lg:basis-1/3 @4xl:basis-0";

/** All of it selects, except the name, which goes to the profile. */
function HighlightCell({
  highlight: { title, member, icon, value, short, items },
  isSelected,
  onSelect,
}: {
  highlight: Highlight;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const preload = () => preloadPlayerModel(member.username);
  const button = (
    <button
      type="button"
      aria-label={`Show ${member.username}, ${title}`}
      aria-pressed={isSelected}
      onClick={onSelect}
      className="absolute inset-0 cursor-pointer border-t-2 border-transparent hover:bg-white/5 aria-pressed:border-secondary-foreground aria-pressed:bg-white/10"
    />
  );
  return (
    <li onPointerEnter={preload} onFocus={preload} className={CELL_CLASS}>
      {items ? <ItemsTooltip items={items}>{button}</ItemsTooltip> : button}
      <div className="pointer-events-none relative flex min-w-0 flex-1 flex-col justify-center gap-y-2.5 [&_a]:pointer-events-auto">
        <div className="flex items-center gap-x-2.5">
          {icon && (
            <PixelIcon
              src={icon}
              className="size-8 shrink-0 drop-shadow-solid-sm"
            />
          )}
          <div className="min-w-0">
            <p className="truncate text-xs text-muted-foreground">{title}</p>
            {(value ?? short) && (
              <p className="truncate font-runescape text-lg leading-5 text-osrs-yellow solid-text-shadow">
                {value ?? short}
              </p>
            )}
          </div>
        </div>
        <div className="flex min-w-0">
          <HighlightName member={member} className="gap-x-1 text-lg" />
        </div>
      </div>
    </li>
  );
}

const MAX_TOOLTIP_ITEMS = 24;

/** Names everything in a highlight that is about more than one item. */
function ItemsTooltip({
  items,
  opensOnClick,
  children,
}: {
  items: HighlightItem[];
  /** For a touchscreen, which can't hover. */
  opensOnClick?: boolean;
  children: React.ReactElement;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  // Prevented, or the tooltip closes itself on a click.
  const clickProps = opensOnClick && {
    onPointerDown: (event: React.PointerEvent) => event.preventDefault(),
    onClick: (event: React.MouseEvent) => {
      event.preventDefault();
      setIsOpen(true);
    },
  };
  return (
    <Tooltip open={isOpen} onOpenChange={setIsOpen}>
      <TooltipTrigger asChild {...clickProps}>
        {children}
      </TooltipTrigger>
      <TooltipContent className="max-w-[calc(100vw-16px)] px-3 py-2 font-runescape text-base leading-none solid-text-shadow">
        <ul
          className={cn(
            "grid gap-x-5 gap-y-1",
            items.length > MAX_TOOLTIP_ITEMS / 3 && "grid-cols-2",
          )}
        >
          {items
            .slice(0, MAX_TOOLTIP_ITEMS)
            .map(({ id, name, value }, index) => (
              <li key={index} className="flex min-w-0 items-center gap-x-2">
                <ItemIcon id={id} alt="" size={24} className="shrink-0" />
                <span className="truncate text-osrs-white">{name}</span>
                {value && (
                  <span className="ml-auto pl-3 text-osrs-yellow">{value}</span>
                )}
              </li>
            ))}
        </ul>
        {items.length > MAX_TOOLTIP_ITEMS && (
          <p className="mt-2 text-osrs-light-gray">
            and {items.length - MAX_TOOLTIP_ITEMS} more
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}

const HighlightName = ({
  member,
  className,
}: Pick<Highlight, "member"> & { className?: string }) => (
  <PlayerName
    username={member.username}
    perks={member.perks}
    accountType={member.accountType}
    rankIcon={member.clan.icon}
    rankTitle={member.clan.title}
    className={cn("max-w-full", className)}
  />
);

const PixelIcon = ({ src, className }: { src: string; className?: string }) => (
  <img
    // A new element each time, so the last picture doesn't linger.
    key={src}
    src={src}
    alt=""
    className={cn("object-contain [image-rendering:pixelated]", className)}
  />
);

const toLeader = (member: ClanMember): Highlight => ({
  title: member.clan.title,
  member,
});

function toHighlight(moment: ClanMoment): Highlight | undefined {
  const { member } = moment;
  // Nothing for a kind that is gone, which a cached answer can still have.
  switch (moment.kind) {
    case "biggest_drop":
      return {
        title: "Biggest drop",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `${numberWithAbbreviation(moment.value)} gp`,
        detail: moment.itemName && <WikiLink name={moment.itemName} />,
      };
    case "rarest_drop":
      return {
        title: "Rarest drop",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `1/${numberWithDelimiter(moment.value)}`,
        detail: moment.itemName && <WikiLink name={moment.itemName} />,
      };
    case "new_pet":
      return {
        title: "New pet",
        member,
        icon: itemIconUrl(moment.itemId),
        short: moment.itemName,
        detail: moment.itemName && <WikiLink name={moment.itemName} />,
      };
    case "most_money":
      return {
        title: "Most money made",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `${numberWithAbbreviation(moment.value)} gp`,
        detail: `${moment.dropCount} big ${moment.dropCount === 1 ? "drop" : "drops"}`,
        // A cached answer can be from before these were sent along.
        items: moment.drops?.map(({ itemId, itemName, value }) => ({
          id: itemId,
          name: itemName ?? "Unknown item",
          value: `${numberWithAbbreviation(value)} gp`,
        })),
      };
    case "most_log_slots":
      return {
        title: "Most log slots",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `${moment.value} new`,
        items: moment.itemIds?.map((id) => ({
          id,
          name: COLLECTION_LOG_ITEMS[id] ?? "Unknown item",
        })),
      };
  }
}
