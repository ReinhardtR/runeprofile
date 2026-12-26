import { useHydrated } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { LoaderCircle } from "lucide-react";
import React from "react";

import SkillIconsLarge from "~/core/assets/skill-icons-large.json";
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
import { Skeleton } from "~/shared/components/ui/skeleton";
import { WikiLink } from "~/shared/components/wiki-link";
import {
  base64ImgSrc,
  cn,
  itemIconUrl,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

type Highlight = {
  title: string;
  member: Pick<ClanMember, "username" | "accountType" | "perks"> & {
    clan: Pick<ClanMember["clan"], "icon" | "title">;
  };
  icon?: string;
  value?: string;
  detail?: React.ReactNode;
};

/** The clan's standouts of the week: one player large, the rest to pick from. */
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

  const isQuiet = !isPending && moments.length === 0;
  const highlights = isPending
    ? []
    : isQuiet
      ? clan.members.map(toLeader)
      : moments.map(toHighlight);
  const current = highlights[selected] ?? highlights[0];

  // Reported by the scene itself, so there is no endless spinner in a browser
  // that can't draw it.
  const [isModelLoading, setIsModelLoading] = React.useState(false);
  const PanelHeading = Heading === "h1" ? "h2" : "h4";

  return (
    <section className="flex overflow-hidden rounded-lg border bg-card max-lg:flex-col">
      <div className="relative h-[330px] min-w-0 bg-[radial-gradient(ellipse_at_50%_65%,rgb(255_255_255/0.07),transparent_65%)] lg:h-[450px] lg:flex-1">
        {branding?.bannerUrl && (
          <>
            <img
              src={branding.bannerUrl}
              alt=""
              className="absolute inset-0 size-full object-cover"
            />
            {/* Keeps the name and the player readable on any picture. */}
            <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(0_0_0/0.65),rgb(0_0_0/0.25)_45%,rgb(0_0_0/0.6))]" />
          </>
        )}
        <div className="absolute left-5 top-5 z-10 flex max-w-[calc(100%-40px)] items-start gap-x-4">
          {branding?.logoUrl && (
            <img
              src={branding.logoUrl}
              alt=""
              className="size-16 shrink-0 rounded-md object-cover"
            />
          )}
          <div className="min-w-0">
            <Heading className="text-4xl font-bold leading-none text-secondary-foreground">
              {clan?.name ?? name}
            </Heading>
            {clan ? (
              <p className="mt-2 text-sm text-muted-foreground">
                {clan.total} {clan.total === 1 ? "member" : "members"}
              </p>
            ) : (
              <Skeleton className="mt-2 h-5 w-20" />
            )}
            {branding && <ClanLinkList links={branding.links} />}
          </div>
        </div>
        {current?.icon && (
          <PixelIcon
            src={current.icon}
            className="absolute bottom-6 right-[8%] size-24 drop-shadow-solid md:size-36"
          />
        )}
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
            />
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col border-l max-lg:border-l-0 max-lg:border-t lg:w-[400px]">
        <PanelHeading className="border-b px-5 py-3 text-sm font-semibold text-primary">
          {isQuiet ? "Clan leadership" : "This week"}
        </PanelHeading>
        <ul className="flex flex-1 flex-col divide-y divide-border/60">
          {isPending &&
            Array.from({ length: 6 }, (_, index) => (
              <li
                key={index}
                className="flex min-h-[64px] flex-1 items-center gap-x-4 px-5"
              >
                <Skeleton className="size-9" />
                <Skeleton className="h-5 w-32" />
              </li>
            ))}
          {highlights.map((highlight, index) => (
            <HighlightRow
              key={index}
              highlight={highlight}
              isSelected={highlight === current}
              onSelect={() => setSelected(index)}
            />
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The whole row selects; the links in it still go where they say. */
function HighlightRow({
  highlight: { title, member, icon, value, detail },
  isSelected,
  onSelect,
}: {
  highlight: Highlight;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const preload = () => preloadPlayerModel(member.username);
  return (
    <li
      onPointerEnter={preload}
      onFocus={preload}
      className={cn(
        "relative flex min-h-[64px] flex-1 items-center gap-x-4 px-5 py-2 font-runescape hover:bg-white/5",
        isSelected && "bg-white/[0.07]",
      )}
    >
      <button
        type="button"
        aria-label={`Show ${member.username}, ${title}`}
        aria-pressed={isSelected}
        onClick={onSelect}
        className="absolute inset-0 cursor-pointer"
      />
      {isSelected && (
        <span className="absolute inset-y-0 left-0 w-0.5 bg-primary" />
      )}
      {icon && (
        <PixelIcon
          src={icon}
          className="pointer-events-none relative size-9 shrink-0 drop-shadow-solid-sm"
        />
      )}
      <div className="pointer-events-none relative min-w-0 flex-1 [&_a]:pointer-events-auto">
        <p className="font-sans text-xs text-muted-foreground">{title}</p>
        <PlayerName
          username={member.username}
          perks={member.perks}
          accountType={member.accountType}
          rankIcon={member.clan.icon}
          rankTitle={member.clan.title}
          className="mt-0.5 max-w-full text-xl"
        />
      </div>
      <div className="pointer-events-none relative max-w-[45%] text-right text-lg leading-tight [&_a]:pointer-events-auto">
        <p className="text-osrs-yellow">{value}</p>
        <p className="text-osrs-light-gray">{detail}</p>
      </div>
    </li>
  );
}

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

function toHighlight(moment: ClanMoment): Highlight {
  const { member } = moment;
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
        detail: moment.itemName && <WikiLink name={moment.itemName} />,
      };
    case "most_money":
      return {
        title: "Most money made",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `${numberWithAbbreviation(moment.value)} gp`,
        detail: `${moment.dropCount} big ${moment.dropCount === 1 ? "drop" : "drops"}`,
      };
    case "most_log_slots":
      return {
        title: "Most log slots",
        member,
        icon: itemIconUrl(moment.itemId),
        value: `${moment.value} new`,
      };
    case "xp_milestone":
      return {
        title: "XP milestone",
        member,
        icon: skillIconUrl(moment.skill),
        value: `${numberWithAbbreviation(moment.value)} XP`,
        detail: moment.skill,
      };
    case "level_up":
      return {
        title: "Highest level up",
        member,
        icon: skillIconUrl(moment.skill),
        value: `Level ${moment.value}`,
        detail: moment.skill,
      };
  }
}

const skillIconUrl = (skill: string) =>
  base64ImgSrc(
    SkillIconsLarge[skill.toLowerCase() as keyof typeof SkillIconsLarge],
  );
