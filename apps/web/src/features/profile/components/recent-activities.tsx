import {
  ActivityEventType,
  COLLECTION_LOG_ITEMS,
  MAX_SKILL_XP,
  getAchievementDiaryAreaName,
  getAchievementDiaryTierName,
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
  getKcBossName,
  getQuestById,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import CombatAchievementTierIcons from "~/core/assets/combat-achievement-tier-icons.json";
import HiscoreIcons from "~/core/assets/hiscore-icons.json";
import AchievementDiaryIcon from "~/core/assets/icons/achievement-diaries.png";
import QuestIcon from "~/core/assets/icons/quest.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import SkillIconsLarge from "~/core/assets/skill-icons-large.json";
import { Card } from "~/features/profile/components/card";
import { GameIcon } from "~/shared/components/icons";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import {
  cn,
  formatRelativeTime,
  itemIconUrl,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

type ProfileRecentActivity = Profile["recentActivities"][number] & {
  createdAt: string;
};

const ActivityRenderMap = {
  [ActivityEventType.LEVEL_UP]: RenderLevelUpEvent,
  [ActivityEventType.XP_MILESTONE]: RenderXpMilestoneEvent,
  [ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED]:
    RenderAchievementDiaryTierCompletedEvent,
  [ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED]:
    RenderCombatAchievementTierReachedEvent,
  [ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED]:
    RenderCombatAchievementTaskCompletedEvent,
  [ActivityEventType.QUEST_COMPLETED]: RenderQuestCompletedEvent,
  [ActivityEventType.MAXED]: RenderMaxedEvent,
  [ActivityEventType.VALUABLE_DROP]: RenderValuableDropEvent,
  [ActivityEventType.PET_OBTAINED]: RenderPetObtainedEvent,
  [ActivityEventType.KC_MILESTONE]: RenderKcMilestoneEvent,
};

export function RecentActivities({
  events,
}: {
  events: Profile["recentActivities"];
}) {
  return (
    <Card className="xl:w-full xl:h-24 items-start xl:items-end pb-3 grid grid-cols-3 xl:grid-cols-10 px-3 py-6 xl:pt-5 xl:[&>:nth-child(n+12)]:hidden">
      <p className="font-runescape text-osrs-orange text-lg absolute -top-4 text-center inset-x-0 font-bold solid-text-shadow">
        Latest Activities
      </p>
      {events.map((event, idx) => {
        const Renderer =
          ActivityRenderMap[event.type as keyof typeof ActivityRenderMap];
        if (!Renderer) return null;
        return (
          <Renderer
            key={idx}
            // @ts-expect-error event type is narrowed per renderer
            event={event}
          />
        );
      })}
      {events.length === 0 && (
        <div className="flex flex-row items-center justify-center col-span-3 xl:col-span-10 my-auto">
          <p className="text-xl font-runescape text-osrs-gray">
            None tracked yet
          </p>
        </div>
      )}
    </Card>
  );
}

function RenderLevelUpEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.LEVEL_UP }
  >;
}) {
  const skillIcon =
    SkillIconsLarge[
      event.data.name.toLowerCase() as unknown as keyof typeof SkillIconsLarge
    ];
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <GameIcon
            src={skillIcon}
            alt={event.data.name}
            size={36}
            className="drop-shadow-solid-sm"
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            Lvl. {event.data.level}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          Reached level{" "}
          <span className="text-secondary-foreground">{event.data.level}</span>{" "}
          in{" "}
          <span className="text-secondary-foreground">{event.data.name}</span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderXpMilestoneEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.XP_MILESTONE }
  >;
}) {
  const skillIcon =
    SkillIconsLarge[
      event.data.name.toLowerCase() as unknown as keyof typeof SkillIconsLarge
    ];
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <GameIcon
            src={skillIcon}
            alt={event.data.name}
            size={36}
            className="drop-shadow-solid-sm"
          />
          <p
            className={cn("font-runescape text-osrs-orange solid-text-shadow", {
              "shimmer-text": event.data.xp >= MAX_SKILL_XP,
            })}
          >
            {numberWithAbbreviation(event.data.xp)}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          Reached{" "}
          <span className="text-secondary-foreground">
            {numberWithAbbreviation(event.data.xp)}
          </span>{" "}
          XP in{" "}
          <span className="text-secondary-foreground">{event.data.name}</span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderKcMilestoneEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.KC_MILESTONE }
  >;
}) {
  const { boss, kc } = event.data;
  const bossName = getKcBossName(boss);
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <GameIcon
            src={HiscoreIcons[boss as keyof typeof HiscoreIcons]}
            alt={bossName}
            size={36}
            className="drop-shadow-solid-sm"
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            {numberWithAbbreviation(kc)} KC
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          {kc === 1 ? "Got their " : "Reached "}
          <span className="text-secondary-foreground">
            {kc === 1 ? "first" : numberWithDelimiter(kc)}
          </span>{" "}
          KC at <span className="text-secondary-foreground">{bossName}</span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderAchievementDiaryTierCompletedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED }
  >;
}) {
  const areaName = getAchievementDiaryAreaName(event.data.areaId) ?? "Unknown";
  const tierName = getAchievementDiaryTierName(event.data.tier) ?? "Unknown";
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <img
            src={AchievementDiaryIcon}
            className="size-9 object-contain drop-shadow-solid-sm"
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            {tierName}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          Completed{" "}
          <span className="text-secondary-foreground">
            {areaName} {tierName}
          </span>{" "}
          Diary
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderCombatAchievementTierReachedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED }
  >;
}) {
  const tierIcon =
    CombatAchievementTierIcons[
      event.data.tierId as unknown as keyof typeof CombatAchievementTierIcons
    ];
  const tierName = getCombatAchievementTierName(event.data.tierId) ?? "Unknown";
  const shortTierName = tierName === "Grandmaster" ? "GM" : tierName;
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <GameIcon
            src={tierIcon}
            alt={tierName}
            size={36}
            className="drop-shadow-solid-xs"
          />
          <p
            className={cn(
              "font-runescape text-osrs-orange solid-text-shadow",
              event.data.tierId === 6 && "shimmer-text",
            )}
          >
            {shortTierName}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent className="w-78">
        <p className="font-semibold text-sm">
          Reached the{" "}
          <span className="text-secondary-foreground">{tierName}</span> Combat
          Achievement Tier
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderCombatAchievementTaskCompletedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED }
  >;
}) {
  const task = getCombatAchievementTaskByIndex(event.data.taskIndex);
  const tierIcon =
    CombatAchievementTierIcons[
      task?.tierId as unknown as keyof typeof CombatAchievementTierIcons
    ];
  const tierName = task
    ? (getCombatAchievementTierName(task.tierId) ?? "Unknown")
    : "Unknown";
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          {tierIcon ? (
            <GameIcon
              src={tierIcon}
              alt={tierName}
              size={36}
              className="drop-shadow-solid-xs"
            />
          ) : (
            <img
              src={QuestionMarkImage}
              alt="Combat Achievement"
              className="size-9 object-contain drop-shadow-solid-xs"
            />
          )}
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            Task
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent className="w-78">
        <p className="font-semibold text-sm">
          Completed{" "}
          <span className="text-secondary-foreground">
            {task?.name ?? "Unknown Task"}
          </span>
        </p>
        {task && (
          <p className="text-xs text-muted-foreground mt-1">
            {task.description}
          </p>
        )}
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderQuestCompletedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.QUEST_COMPLETED }
  >;
}) {
  const quest = getQuestById(event.data.questId);
  const name = quest?.name ?? "Unknown";
  const points = quest?.points ?? 0;
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <img
            src={QuestIcon}
            className="size-9 object-contain drop-shadow-solid-sm"
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            {points} {points === 1 ? "pt" : "pts"}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          Completed <span className="text-secondary-foreground">{name}</span>{" "}
          Quest
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderMaxedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.MAXED }
  >;
}) {
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <GameIcon
            src={MiscIcons["max_cape"]}
            alt="Max cape"
            size={36}
            className="drop-shadow-solid-sm"
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow shimmer-text">
            Maxed
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">Max Total Level</p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderValuableDropEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.VALUABLE_DROP }
  >;
}) {
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <img
            src={itemIconUrl(event.data.itemId)}
            className="size-9 object-contain drop-shadow-solid-sm"
            style={{ imageRendering: "pixelated" }}
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            {numberWithAbbreviation(event.data.value)}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          Received a valuable drop worth{" "}
          <span className="text-secondary-foreground">
            {numberWithDelimiter(event.data.value)} gp
          </span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

function RenderPetObtainedEvent({
  event,
}: {
  event: Extract<
    ProfileRecentActivity,
    { type: typeof ActivityEventType.PET_OBTAINED }
  >;
}) {
  const { itemId, count } = event.data;
  const itemName = COLLECTION_LOG_ITEMS[itemId] ?? "Unknown";
  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="flex flex-col items-center justify-center col-span-1">
          <img
            src={itemIconUrl(itemId)}
            alt={itemName}
            className="size-9 object-contain drop-shadow-solid-sm"
            style={{ imageRendering: "pixelated" }}
          />
          <p className="font-runescape text-osrs-orange solid-text-shadow">
            {count > 1 ? `Pet x${count}` : "Pet"}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold text-sm">
          {count > 1 ? "Received a duplicate pet " : "Received a new pet "}
          <span className="text-secondary-foreground">{itemName}</span>
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {formatRelativeTime(event.createdAt)}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}
