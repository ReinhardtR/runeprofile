import React from "react";

import {
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getQuestById,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import AchievementDiaryIcon from "~/core/assets/icons/achievement-diaries.png";
import QuestIcon from "~/core/assets/icons/quest.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import SkillIconsLarge from "~/core/assets/skill-icons-large.json";
import SkillIcons from "~/core/assets/skills-icons.json";
import { GameIcon } from "~/shared/components/icons";
import { ItemIcon } from "~/shared/components/item-icon";
import { Panel, ScrollArea } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import {
  cn,
  formatRelativeTime,
  numberWithAbbreviation,
  numberWithDelimiter,
  wikiUrl,
} from "~/shared/utils";

type IconSize = "large" | "small";

/** For icons drawn as smooth images, which have no pixel grid to stick to. */
const IMAGE_CLASS: Record<IconSize, string> = {
  large: "size-10",
  small: "size-7",
};

type StripEntry = {
  icon: React.ReactNode;
  /** Under the icon. Left out when the icon says it all. */
  label?: React.ReactNode;
  /** The one-line story, shown on hover. */
  summary: React.ReactNode;
  note?: string;
  href?: string;
  isMilestone?: boolean;
};

export function RecentCollections({
  events,
  className,
}: {
  events: Profile["recentItems"];
  className?: string;
}) {
  return (
    <ActivityStrip
      title="Latest Collections"
      className={className}
      entries={events.map(({ data, createdAt }) => {
        const name = COLLECTION_LOG_ITEMS[data.itemId] ?? "Unknown";
        return {
          icon: <ItemIcon id={data.itemId} alt={name} size={72} />,
          summary: name,
          href: wikiUrl(name),
          createdAt,
        };
      })}
    />
  );
}

export function RecentActivities({
  events,
  className,
}: {
  events: Profile["recentActivities"];
  className?: string;
}) {
  return (
    <ActivityStrip
      title="Latest Activities"
      className={className}
      entries={describeAll(events, "large")}
    />
  );
}

/** The same events as RecentActivities, spelled out one per line. */
export function RecentActivityList({
  events,
  className,
}: {
  events: Profile["recentActivities"];
  className?: string;
}) {
  const entries = describeAll(events, "small");

  return (
    <Panel
      title="Latest Activities"
      className={cn("flex flex-col p-1 pt-3", className)}
    >
      {entries.length === 0 ? (
        <p className="m-auto text-osrs-gray">None tracked yet</p>
      ) : (
        <ScrollArea className="osrs-well min-h-0">
          <ul>
            {entries.map(({ icon, summary, href, note, createdAt }, index) => (
              <li
                key={index}
                title={note}
                className="border-b border-black/60 text-osrs-white odd:bg-white/[0.04]"
              >
                <EntryLink
                  href={href}
                  className="flex items-center gap-x-2.5 px-2 py-2 [a&]:hover:bg-white/10"
                >
                  <span className="flex w-9 shrink-0 items-center justify-center drop-shadow-solid-sm">
                    {icon}
                  </span>
                  <span className="flex min-w-0 flex-col gap-y-1">
                    <span>{summary}</span>
                    <span
                      className="text-osrs-light-gray"
                      suppressHydrationWarning
                    >
                      {formatRelativeTime(createdAt)}
                    </span>
                  </span>
                </EntryLink>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </Panel>
  );
}

function describeAll(events: Profile["recentActivities"], size: IconSize) {
  return events.flatMap((event) => {
    const entry = describeActivity(event, size);
    return entry ? [{ ...entry, createdAt: event.createdAt }] : [];
  });
}

/** A link when there is somewhere to go, otherwise plain. */
function EntryLink({
  href,
  ...props
}: React.ComponentProps<"a"> & React.ComponentProps<"div">) {
  if (!href) return <div {...props} />;
  return <a href={href} target="_blank" rel="noreferrer" {...props} />;
}

/** As many entries as fit on one row, or three rows on a narrow screen. */
function ActivityStrip({
  title,
  entries,
  className,
}: {
  title: string;
  entries: (StripEntry & { createdAt: string })[];
  className?: string;
}) {
  return (
    <Panel title={title} className={cn("@container px-1.5", className)}>
      {entries.length === 0 ? (
        <p className="flex h-[88px] items-center justify-center text-osrs-gray">
          None tracked yet
        </p>
      ) : (
        <ul className="grid auto-rows-[0px] grid-cols-[repeat(auto-fill,minmax(72px,1fr))] grid-rows-[repeat(3,88px)] overflow-hidden @xl:grid-rows-[88px]">
          {entries.map((entry, index) => (
            <li
              key={index}
              className="flex items-center justify-center overflow-hidden"
            >
              <StripCell {...entry} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function StripCell({
  icon,
  label,
  summary,
  note,
  href,
  isMilestone,
  createdAt,
}: StripEntry & { createdAt: string }) {
  const content = (
    <>
      <span className="flex h-[58px] items-center justify-center drop-shadow-solid">
        {icon}
      </span>
      {label !== undefined && (
        <span className={cn("text-osrs-orange", isMilestone && "shimmer-text")}>
          {label}
        </span>
      )}
    </>
  );
  const cellClass =
    "flex h-full w-[72px] flex-col items-center justify-center gap-y-1 hover:brightness-125";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <EntryLink href={href} className={cellClass}>
          {content}
        </EntryLink>
      </TooltipTrigger>
      <TooltipContent className="max-w-[300px]">
        <p className="text-sm font-semibold">{summary}</p>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
        <p className="mt-1 text-xs text-muted-foreground">
          {formatRelativeTime(createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

/** Null for event types this strip doesn't show. */
function describeActivity(
  event: Profile["recentActivities"][number],
  size: IconSize,
): StripEntry | null {
  switch (event.type) {
    case ActivityEventType.LEVEL_UP: {
      const { name, level } = event.data;
      return {
        icon: <SkillIcon name={name} size={size} />,
        label: `Lvl. ${level}`,
        summary: (
          <>
            Reached level <Highlight>{level}</Highlight> in{" "}
            <Highlight>{name}</Highlight>
          </>
        ),
      };
    }
    case ActivityEventType.XP_MILESTONE: {
      const { name, xp } = event.data;
      return {
        icon: <SkillIcon name={name} size={size} />,
        label: numberWithAbbreviation(xp),
        summary: (
          <>
            Reached <Highlight>{numberWithAbbreviation(xp)}</Highlight> XP in{" "}
            <Highlight>{name}</Highlight>
          </>
        ),
        isMilestone: xp >= MAX_SKILL_XP,
      };
    }
    case ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED: {
      const { areaId, tier } = event.data;
      const areaName = getAchievementDiaryAreaName(areaId) ?? "Unknown";
      const tierName = getAchievementDiaryTierName(tier) ?? "Unknown";
      return {
        icon: (
          <img
            src={AchievementDiaryIcon}
            alt=""
            className={IMAGE_CLASS[size]}
          />
        ),
        label: tierName,
        summary: (
          <>
            Completed the{" "}
            <Highlight>
              {areaName} {tierName}
            </Highlight>{" "}
            Diary
          </>
        ),
      };
    }
    case ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED: {
      const { tierId } = event.data;
      const tierName = getCombatAchievementTierName(tierId) ?? "Unknown";
      return {
        icon: <TierIcon tierId={tierId} size={size} />,
        label: tierName === "Grandmaster" ? "GM" : tierName,
        summary: (
          <>
            Reached the <Highlight>{tierName}</Highlight> Combat Achievement
            Tier
          </>
        ),
        isMilestone: tierId === 6,
      };
    }
    case ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED: {
      const task = getCombatAchievementTaskByIndex(event.data.taskIndex);
      return {
        icon: <TierIcon tierId={task?.tierId} size={size} />,
        label: "Task",
        summary: (
          <>
            Completed <Highlight>{task?.name ?? "Unknown Task"}</Highlight>
          </>
        ),
        note: task?.description,
      };
    }
    case ActivityEventType.QUEST_COMPLETED: {
      const quest = getQuestById(event.data.questId);
      const points = quest?.points ?? 0;
      return {
        icon: <img src={QuestIcon} alt="" className={IMAGE_CLASS[size]} />,
        label: `${points} ${points === 1 ? "pt" : "pts"}`,
        summary: (
          <>
            Completed <Highlight>{quest?.name ?? "Unknown"}</Highlight>
          </>
        ),
        href: quest && wikiUrl(quest.name),
      };
    }
    case ActivityEventType.MAXED:
      return {
        icon: (
          <GameIcon
            src={MiscIcons["max_cape"]}
            alt="Max cape"
            size={size === "large" ? 46 : 23}
          />
        ),
        label: "Maxed",
        summary: "Max Total Level",
        isMilestone: true,
      };
    case ActivityEventType.VALUABLE_DROP: {
      const { itemId, value } = event.data;
      return {
        icon: <ItemIcon id={itemId} alt="" size={size === "large" ? 72 : 36} />,
        label: numberWithAbbreviation(value),
        summary: (
          <>
            Received a valuable drop worth{" "}
            <Highlight>{numberWithDelimiter(value)}&nbsp;gp</Highlight>
          </>
        ),
      };
    }
    default:
      return null;
  }
}

function Highlight({ children }: { children: React.ReactNode }) {
  return <span className="text-secondary-foreground">{children}</span>;
}

function SkillIcon({ name, size }: { name: string; size: IconSize }) {
  const icons = size === "large" ? SkillIconsLarge : SkillIcons;
  return (
    <GameIcon
      src={icons[name.toLowerCase() as keyof typeof icons]}
      alt={name}
      size={size === "large" ? 50 : 25}
      className="object-scale-down"
    />
  );
}

function TierIcon({
  tierId,
  size,
}: {
  tierId: number | undefined;
  size: IconSize;
}) {
  const icon =
    CombatAchievementTierIcons[
      String(tierId) as keyof typeof CombatAchievementTierIcons
    ];
  if (!icon)
    return <img src={QuestionMarkImage} alt="" className={IMAGE_CLASS[size]} />;
  return <GameIcon src={icon} alt="" size={size === "large" ? 48 : 32} />;
}
