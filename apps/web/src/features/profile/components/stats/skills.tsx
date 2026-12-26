import {
  MAX_COMBAT_LEVEL,
  MAX_COMBAT_XP,
  MAX_SKILL_LEVEL,
  MAX_SKILL_XP,
  MAX_TOTAL_LEVEL,
  MAX_TOTAL_XP,
  SKILLS,
  getCombatLevelFromSkills,
  getCombatXpFromSkills,
  getLevelFromXP,
  getVirtualLevelFromXP,
  getXPUntilNextLevel,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import TotalLevelIcon from "~/core/assets/icons/skills.png";
import MiscIcons from "~/core/assets/misc-icons.json";
import SkillIcons from "~/core/assets/skills-icons.json";
import { GameIcon } from "~/shared/components/icons";
import { DetailList } from "~/shared/components/osrs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn, numberWithDelimiter } from "~/shared/utils";

export function Skills({ data }: { data: Profile["skills"] }) {
  const xpByName = new Map(data.map((skill) => [skill.name, skill.xp]));
  const skills = SKILLS.map((name) => {
    const xp = xpByName.get(name) ?? 0;
    return { name, xp, level: getLevelFromXP(xp) };
  });

  const combatLevel = getCombatLevelFromSkills(skills);
  const combatXp = getCombatXpFromSkills(skills);
  const totalLevel = skills.reduce((sum, skill) => sum + skill.level, 0);
  const totalXp = skills.reduce((sum, skill) => sum + skill.xp, 0);

  return (
    <TooltipProvider delayDuration={100} skipDelayDuration={0}>
      <div className="flex h-full flex-col gap-0.5">
        <div className="grid flex-1 grid-cols-3 grid-rows-8 gap-0.5">
          {skills.map(({ name, level, xp }) => (
            <LevelTile
              key={name}
              icon={SkillIcons[name.toLowerCase() as keyof typeof SkillIcons]}
              name={name}
              value={level}
              isMax={level === MAX_SKILL_LEVEL}
              isMaxXp={xp >= MAX_SKILL_XP}
              isUntrained={level === 1 || (name === "Hitpoints" && level <= 10)}
              details={[
                { label: `${name} XP`, value: numberWithDelimiter(xp) },
                {
                  label: "XP to next level",
                  value: numberWithDelimiter(getXPUntilNextLevel(xp)),
                },
                ...(level >= MAX_SKILL_LEVEL
                  ? [
                      {
                        label: "Virtual level",
                        value: getVirtualLevelFromXP(xp),
                      },
                    ]
                  : []),
              ]}
            />
          ))}
        </div>
        <div className="grid h-[34px] grid-cols-2 gap-0.5">
          <LevelTile
            icon={MiscIcons["combat"]}
            name="Combat level"
            value={combatLevel}
            isMax={combatLevel === MAX_COMBAT_LEVEL}
            isMaxXp={combatXp === MAX_COMBAT_XP}
            details={[{ label: "Combat level", value: combatLevel }]}
          />
          <LevelTile
            icon={TotalLevelIcon}
            isBase64={false}
            name="Total level"
            value={totalLevel}
            isMax={totalLevel === MAX_TOTAL_LEVEL}
            isMaxXp={totalXp >= MAX_TOTAL_XP}
            details={[
              { label: "Total level", value: totalLevel },
              { label: "Total XP", value: numberWithDelimiter(totalXp) },
            ]}
          />
        </div>
      </div>
    </TooltipProvider>
  );
}

function LevelTile({
  icon,
  isBase64,
  name,
  value,
  isMax,
  isMaxXp,
  isUntrained = false,
  details,
}: {
  icon: string;
  isBase64?: boolean;
  name: string;
  value: number;
  isMax: boolean;
  isMaxXp: boolean;
  isUntrained?: boolean;
  details: React.ComponentProps<typeof DetailList>["rows"];
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="osrs-button flex min-h-0 select-none items-center justify-center gap-x-2">
          <GameIcon
            src={icon}
            alt={name}
            size={25}
            isBase64={isBase64}
            className="object-scale-down"
          />
          <span
            className={cn(
              "min-w-5 text-center font-bold",
              isMax
                ? "text-osrs-green"
                : isUntrained
                  ? "text-osrs-red"
                  : "text-osrs-yellow",
              isMaxXp && "shimmer-text",
            )}
          >
            {value}
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent className="pointer-events-none">
        <DetailList rows={details} />
      </TooltipContent>
    </Tooltip>
  );
}
