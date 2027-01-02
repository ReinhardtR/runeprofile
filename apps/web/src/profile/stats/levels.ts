import totalLevelIcon from "#assets/icons/skills.png";

import type { Profile } from "@runeprofile/contract/site/profiles";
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
import { withCommas } from "@runeprofile/ui/numbers";
import { miscIcon } from "@runeprofile/ui/sprites";

import type { Detail } from "../../components/detail-list.ts";
import { smallSkillIcon } from "../../components/sprites.ts";

export interface Tile {
  readonly name: string;
  readonly icon: string | undefined;
  readonly level: number;
  readonly color: string;
  readonly isMaxXp: boolean;
  readonly details: ReadonlyArray<Detail>;
}

export interface LevelTiles {
  readonly skills: ReadonlyArray<Tile>;
  readonly combat: Tile;
  readonly total: Tile;
  /** Whether virtual levels would show anything else than the real ones. */
  readonly hasVirtualLevels: boolean;
}

const MAXED = "text-osrs-green";
const UNTRAINED = "text-osrs-red";
const TRAINED = "text-osrs-yellow";

const skillTile = (name: string, xp: number, isVirtual: boolean): Tile => {
  const level = getLevelFromXP(xp);
  const virtualLevel = getVirtualLevelFromXP(xp);
  const isMax = level >= MAX_SKILL_LEVEL;
  const isUntrained = level === 1 || (name === "Hitpoints" && level <= 10);
  return {
    name,
    icon: smallSkillIcon(name.toLowerCase()),
    level: isVirtual ? virtualLevel : level,
    color: isMax ? MAXED : isUntrained ? UNTRAINED : TRAINED,
    isMaxXp: xp >= MAX_SKILL_XP,
    details: [
      { label: `${name} XP`, value: withCommas(xp) },
      {
        label: "XP to next level",
        value: withCommas(getXPUntilNextLevel(xp)),
      },
      ...(isMax
        ? [
            isVirtual
              ? { label: "Level", value: `${level}` }
              : { label: "Virtual level", value: `${virtualLevel}` },
          ]
        : []),
    ],
  };
};

export const levelTiles = (
  progress: Profile["skills"],
  isVirtual: { readonly skills: boolean; readonly total: boolean },
): LevelTiles => {
  const xpByName = new Map(progress.map((skill) => [skill.name, skill.xp]));
  const skills = SKILLS.map((name) => ({ name, xp: xpByName.get(name) ?? 0 }));
  const sum = (count: (xp: number) => number) =>
    skills.reduce((total, skill) => total + count(skill.xp), 0);

  const totalXp = sum((xp) => xp);
  const totalLevel = sum(getLevelFromXP);
  const virtualTotalLevel = sum(getVirtualLevelFromXP);
  const hasVirtualLevels = virtualTotalLevel > totalLevel;
  const combatLevel = getCombatLevelFromSkills(skills);

  return {
    hasVirtualLevels,
    skills: skills.map(({ name, xp }) => skillTile(name, xp, isVirtual.skills)),
    combat: {
      name: "Combat level",
      icon: miscIcon("combat"),
      level: combatLevel,
      color: combatLevel === MAX_COMBAT_LEVEL ? MAXED : TRAINED,
      isMaxXp: getCombatXpFromSkills(skills) === MAX_COMBAT_XP,
      details: [{ label: "Combat level", value: `${combatLevel}` }],
    },
    total: {
      name: "Total level",
      icon: totalLevelIcon,
      level: isVirtual.total ? virtualTotalLevel : totalLevel,
      color: totalLevel === MAX_TOTAL_LEVEL ? MAXED : TRAINED,
      isMaxXp: totalXp >= MAX_TOTAL_XP,
      details: [
        { label: "Total level", value: `${totalLevel}` },
        ...(hasVirtualLevels
          ? [{ label: "Virtual total level", value: `${virtualTotalLevel}` }]
          : []),
        { label: "Total XP", value: withCommas(totalXp) },
      ],
    },
  };
};
