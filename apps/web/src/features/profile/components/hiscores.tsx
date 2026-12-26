import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import React from "react";

import {
  HiscoreLeaderboardKey,
  MAX_COMBAT_LEVEL,
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  MAX_TOTAL_LEVEL,
  SKILLS,
  getCombatLevelFromSkills,
  getHiscoreLeaderboardForAccountType,
} from "@runeprofile/runescape";

import { getHiscoresData } from "~/core/api";
import ClueScrollIcons from "~/core/assets/clue-scroll-icons.json";
import HiscoreIcons from "~/core/assets/hiscore-icons.json";
import TotalLevelIcon from "~/core/assets/icons/skills.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import QuestionMarkImage from "~/core/assets/misc/question-mark.png";
import { GameIcon } from "~/shared/components/icons";
import { Separator } from "~/shared/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import {
  cn,
  numberWithAbbreviation,
  numberWithDelimiter,
} from "~/shared/utils";

export function hiscoresQueryOptions(params: {
  leaderboard: HiscoreLeaderboardKey;
  username: string;
}) {
  return queryOptions({
    queryKey: ["hiscores", params],
    queryFn: () => getHiscoresData(params),
  });
}

export function Hiscores({
  username,
  accountTypeId = 0,
  className,
}: {
  username: string;
  accountTypeId?: number;
  className?: string;
}) {
  const hiscoresQuery = useSuspenseQuery(
    hiscoresQueryOptions({
      username,
      leaderboard: getHiscoreLeaderboardForAccountType(accountTypeId),
    }),
  );

  const { skills, activities } = hiscoresQuery.data;

  // Skills laid out in the in-game skill-tab order (SKILLS), matching RuneLite's
  // 3-column grid. "Overall" is excluded here and shown in the summary row instead.
  const skillTiles = SKILLS.map((name) =>
    skills.find((skill) => skill.name === name),
  ).filter((skill): skill is (typeof skills)[number] => Boolean(skill));

  const overall = skills.find((skill) => skill.name === "Overall");
  const combatLevel = getCombatLevelFromSkills(skills);

  // The hiscore activity feed is ordered [minigames/clues/misc..., bosses...],
  // with bosses starting at "Abyssal Sire". Split there so we can group them into
  // separate "Activities" and "Bosses" sections like RuneLite. Only entries with an
  // icon are shown, which drops the non-gameplay noise the raw feed carries (e.g.
  // "Grid Points", "Deadman Points", legacy Bounty Hunter).
  const bossesStartIndex = activities.findIndex(
    (activity) => activity.name === "Abyssal Sire",
  );
  const withIcons = activities.map((activity) => ({
    ...activity,
    icon: activityIcon(activity.name),
  }));
  const activityTiles = (
    bossesStartIndex >= 0 ? withIcons.slice(0, bossesStartIndex) : withIcons
  ).filter((activity) => activity.icon !== null);
  const bossTiles =
    bossesStartIndex >= 0
      ? withIcons.slice(bossesStartIndex).filter((a) => a.icon !== null)
      : [];

  return (
    <TooltipProvider delayDuration={100} skipDelayDuration={0}>
      <div className={cn("flex flex-col gap-y-4 p-1 pt-4", className)}>
        <Section label="Skills">
          <div className="grid grid-cols-3 gap-1">
            {skillTiles.map((skill) => (
              <SkillTile
                key={skill.id}
                name={skill.name}
                level={skill.level}
                xp={skill.xp}
                rank={skill.rank}
              />
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1">
            <SummaryTile
              icon={MiscIcons["combat"]}
              label="Combat Level"
              value={combatLevel}
              isMax={combatLevel === MAX_COMBAT_LEVEL}
            />
            <SummaryTile
              icon={TotalLevelIcon}
              isBase64={false}
              label="Total Level"
              value={overall?.level ?? 0}
              isMax={(overall?.level ?? 0) === MAX_TOTAL_LEVEL}
              extra={
                overall ? (
                  <>
                    <Separator className="my-1" />
                    <TooltipRow
                      label="Overall XP"
                      value={numberWithDelimiter(overall.xp)}
                    />
                  </>
                ) : undefined
              }
            />
          </div>
        </Section>

        {activityTiles.length > 0 && (
          <Section label="Activities">
            <div className="grid grid-cols-3 gap-1">
              {activityTiles.map((activity) => (
                <ActivityTile
                  key={activity.id}
                  name={activity.name}
                  icon={activity.icon!}
                  score={activity.score}
                  rank={activity.rank}
                />
              ))}
            </div>
          </Section>
        )}

        {bossTiles.length > 0 && (
          <Section label="Bosses">
            <div className="grid grid-cols-3 gap-1">
              {bossTiles.map((activity) => (
                <ActivityTile
                  key={activity.id}
                  name={activity.name}
                  icon={activity.icon!}
                  score={activity.score}
                  rank={activity.rank}
                />
              ))}
            </div>
          </Section>
        )}
      </div>
    </TooltipProvider>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </p>
      {children}
    </div>
  );
}

function SkillTile({
  name,
  level,
  xp,
  rank,
}: {
  name: string;
  level: number;
  xp: number;
  rank: number;
}) {
  const icon = hiscoreIcon(name);

  return (
    <Tile
      className="justify-between gap-x-1 px-2 py-1"
      details={
        <>
          <TooltipRow label={name} value={`Lvl ${level}`} />
          <Separator className="my-1" />
          <TooltipRow label="Rank" value={formatRank(rank)} />
          <TooltipRow label="XP" value={numberWithDelimiter(xp)} />
        </>
      }
    >
      {icon ? (
        <GameIcon
          src={icon}
          alt={name}
          size={22}
          className="shrink-0 drop-shadow-solid-sm"
        />
      ) : (
        <img
          src={QuestionMarkImage}
          alt={name}
          className="size-5 shrink-0 object-contain"
        />
      )}
      <span
        className={cn("text-secondary-foreground", {
          "text-osrs-green": level === MAX_SKILL_LEVEL,
          "shimmer-text": xp >= MAX_SKILL_XP,
        })}
      >
        {level}
      </span>
    </Tile>
  );
}

function ActivityTile({
  name,
  icon,
  score,
  rank,
}: {
  name: string;
  icon: string;
  score: number;
  rank: number;
}) {
  // Unranked entries come back with rank -1 (and score 0), so rank is the signal.
  // Some activities (LMS, PvP Arena) carry a real score but no rank, so the score
  // itself decides whether we show a value; rank is reported separately. Large
  // scores are abbreviated (e.g. 44.8K) to keep the compact 3-column grid tidy.
  const scoreLabel = score > 0 ? String(numberWithAbbreviation(score)) : "--";

  return (
    <Tile
      className="justify-between gap-x-1 px-2 py-1"
      details={
        <>
          <span className="text-sm font-semibold text-foreground">{name}</span>
          <Separator className="my-1" />
          <TooltipRow label="Rank" value={formatRank(rank)} />
          <TooltipRow
            label="Score"
            value={score > 0 ? numberWithDelimiter(score) : "--"}
          />
        </>
      }
    >
      <GameIcon
        src={icon}
        alt={name}
        size={22}
        className="shrink-0 drop-shadow-solid-sm"
      />
      <span
        className={
          score > 0 ? "text-secondary-foreground" : "text-muted-foreground"
        }
      >
        {scoreLabel}
      </span>
    </Tile>
  );
}

function SummaryTile({
  icon,
  isBase64 = true,
  label,
  value,
  isMax,
  extra,
}: {
  icon: string;
  isBase64?: boolean;
  label: string;
  value: number;
  isMax: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <Tile
      className="justify-center gap-x-2 py-1.5"
      details={
        <>
          <TooltipRow label={label} value={value} />
          {extra}
        </>
      }
    >
      <GameIcon
        src={icon}
        alt={label}
        size={20}
        isBase64={isBase64}
        className="drop-shadow-solid-sm"
      />
      <span
        className={cn("text-secondary-foreground", {
          "text-osrs-green": isMax,
        })}
      >
        {value}
      </span>
    </Tile>
  );
}

/** Shows its details on hover and focus, and on tap where there is no hover. */
function Tile({
  details,
  className,
  children,
}: {
  details: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <Tooltip open={isOpen} onOpenChange={setIsOpen}>
      <TooltipTrigger
        type="button"
        onClick={(event) => {
          // Clicking a trigger closes its tooltip by default.
          event.preventDefault();
          setIsOpen(true);
        }}
        className={cn(
          "flex w-full select-none items-center rounded-md border bg-card font-runescape text-xl leading-none transition-colors solid-text-shadow hover:border-primary",
          className,
        )}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="pointer-events-none flex w-[220px] flex-col p-2.5">
        {details}
      </TooltipContent>
    </Tooltip>
  );
}

function TooltipRow({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="flex flex-row items-center justify-between text-sm">
      <span className="font-semibold text-foreground">{label}</span>
      <span className="font-semibold text-secondary-foreground">{value}</span>
    </div>
  );
}

function formatRank(rank: number) {
  return rank >= 0 ? numberWithDelimiter(rank) : "--";
}

function activityIcon(name: string) {
  return name.startsWith("Clue Scrolls")
    ? clueScrollIcon(name)
    : hiscoreIcon(name);
}

function clueScrollIcon(name: string) {
  const tier = name.match(/\((.*?)\)/);
  if (!tier || tier.length < 2) return null;
  const tierName = tier[1].toLowerCase();
  return ClueScrollIcons[tierName as keyof typeof ClueScrollIcons] || null;
}

function hiscoreIcon(name: string) {
  return HiscoreIcons[name as keyof typeof HiscoreIcons] || null;
}
