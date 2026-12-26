import { useAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";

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

// Two settings, as in RuneLite's virtual levels plugin.
const virtualSkillsAtom = atomWithStorage("virtual-skill-levels", false);
const virtualTotalAtom = atomWithStorage("virtual-total-level", false);

export function Skills({ data }: { data: Profile["skills"] }) {
  const [virtualSkills, setVirtualSkills] = useAtom(virtualSkillsAtom);
  const [virtualTotal, setVirtualTotal] = useAtom(virtualTotalAtom);

  const xpByName = new Map(data.map((skill) => [skill.name, skill.xp]));
  const skills = SKILLS.map((name) => {
    const xp = xpByName.get(name) ?? 0;
    return {
      name,
      xp,
      level: getLevelFromXP(xp),
      virtualLevel: getVirtualLevelFromXP(xp),
    };
  });

  const combatLevel = getCombatLevelFromSkills(skills);
  const combatXp = getCombatXpFromSkills(skills);
  const totalLevel = skills.reduce((sum, skill) => sum + skill.level, 0);
  const virtualTotalLevel = skills.reduce(
    (sum, skill) => sum + skill.virtualLevel,
    0,
  );
  const hasVirtualLevels = virtualTotalLevel > totalLevel;
  const totalXp = skills.reduce((sum, skill) => sum + skill.xp, 0);

  return (
    <TooltipProvider delayDuration={100} skipDelayDuration={0}>
      <div className="flex h-full flex-col gap-y-px p-1 pt-2">
        <div className="grid flex-1 grid-cols-3 grid-rows-8 gap-px">
          {skills.map(({ name, level, virtualLevel, xp }) => (
            <LevelTile
              key={name}
              icon={SkillIcons[name.toLowerCase() as keyof typeof SkillIcons]}
              name={name}
              value={virtualSkills ? virtualLevel : level}
              virtual={
                hasVirtualLevels
                  ? {
                      isShown: virtualSkills,
                      onToggle: () => setVirtualSkills(!virtualSkills),
                    }
                  : undefined
              }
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
                      virtualSkills
                        ? { label: "Level", value: level }
                        : { label: "Virtual level", value: virtualLevel },
                    ]
                  : []),
              ]}
            />
          ))}
        </div>
        <div className="grid h-[31px] grid-cols-2 gap-px">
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
            value={virtualTotal ? virtualTotalLevel : totalLevel}
            virtual={
              hasVirtualLevels
                ? {
                    isShown: virtualTotal,
                    onToggle: () => setVirtualTotal(!virtualTotal),
                  }
                : undefined
            }
            isMax={totalLevel === MAX_TOTAL_LEVEL}
            isMaxXp={totalXp >= MAX_TOTAL_XP}
            details={[
              { label: "Total level", value: totalLevel },
              ...(hasVirtualLevels
                ? [{ label: "Virtual total level", value: virtualTotalLevel }]
                : []),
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
  virtual,
  details,
}: {
  icon: string;
  isBase64?: boolean;
  name: string;
  value: number;
  isMax: boolean;
  isMaxXp: boolean;
  isUntrained?: boolean;
  /** Makes the tile a button that switches to virtual levels and back. */
  virtual?: { isShown: boolean; onToggle: () => void };
  details: React.ComponentProps<typeof DetailList>["rows"];
}) {
  const Tile = virtual ? "button" : "div";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Tile
          {...(virtual && {
            type: "button",
            onClick: virtual.onToggle,
            "aria-pressed": virtual.isShown,
          })}
          className={cn(
            "osrs-button flex min-h-0 select-none items-center justify-center gap-x-2",
            virtual && "cursor-pointer",
          )}
        >
          <GameIcon
            src={icon}
            alt={name}
            size={24}
            isBase64={isBase64}
            className="object-scale-down drop-shadow-solid-sm"
          />
          <span
            className={cn(
              "text-center text-lg font-bold leading-none",
              // Room for three digits, so the icons stay in line.
              virtual?.isShown ? "min-w-8" : "min-w-6",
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
        </Tile>
      </TooltipTrigger>
      <TooltipContent className="pointer-events-none">
        <DetailList rows={details} />
        {virtual && (
          <p className="pb-1 pt-1.5 text-xs text-muted-foreground">
            Click to show {virtual.isShown ? "real" : "virtual"} levels
          </p>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
