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
import { GameIcon } from "~/shared/components/icons";
import { ItemIcon } from "~/shared/components/item-icon";
import { Panel } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import {
  cn,
  formatRelativeTime,
  itemWikiUrl,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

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
          href: itemWikiUrl(name),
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
      entries={events.flatMap((event) => {
        const entry = describeActivity(event);
        return entry ? [{ ...entry, createdAt: event.createdAt }] : [];
      })}
    />
  );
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
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className={cellClass}>
            {content}
          </a>
        ) : (
          <div className={cellClass}>{content}</div>
        )}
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
): StripEntry | null {
  switch (event.type) {
    case ActivityEventType.LEVEL_UP: {
      const { name, level } = event.data;
      return {
        icon: <SkillIcon name={name} />,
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
        icon: <SkillIcon name={name} />,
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
        icon: <img src={AchievementDiaryIcon} alt="" className="size-10" />,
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
        icon: <TierIcon tierId={tierId} />,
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
        icon: <TierIcon tierId={task?.tierId} />,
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
        icon: <img src={QuestIcon} alt="" className="size-10" />,
        label: `${points} ${points === 1 ? "pt" : "pts"}`,
        summary: (
          <>
            Completed <Highlight>{quest?.name ?? "Unknown"}</Highlight>
          </>
        ),
      };
    }
    case ActivityEventType.MAXED:
      return {
        icon: <GameIcon src={MiscIcons["max_cape"]} alt="Max cape" size={46} />,
        label: "Maxed",
        summary: "Max Total Level",
        isMilestone: true,
      };
    case ActivityEventType.VALUABLE_DROP: {
      const { itemId, value } = event.data;
      return {
        icon: <ItemIcon id={itemId} alt="" size={72} />,
        label: numberWithAbbreviation(value),
        summary: (
          <>
            Received a valuable drop worth{" "}
            <Highlight>{numberWithDelimiter(value)} gp</Highlight>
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

function SkillIcon({ name }: { name: string }) {
  return (
    <GameIcon
      src={SkillIconsLarge[name.toLowerCase() as keyof typeof SkillIconsLarge]}
      alt={name}
      size={50}
    />
  );
}

function TierIcon({ tierId }: { tierId: number | undefined }) {
  const icon =
    CombatAchievementTierIcons[
      String(tierId) as keyof typeof CombatAchievementTierIcons
    ];
  if (!icon) return <img src={QuestionMarkImage} alt="" className="size-10" />;
  return <GameIcon src={icon} alt="" size={48} />;
}
