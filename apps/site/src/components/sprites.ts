import accountTypes from "#assets/account-type-icons.json";
import caMonsters from "#assets/ca-monster-icons.json";
import clanRanks from "#assets/clan-rank-icons.json";
import clueScrolls from "#assets/clue-scroll-icons.json";
import clogRanks from "#assets/collection-log-rank-icons.json";
import caTiers from "#assets/combat-achievement-tier-icons.json";
import hiscores from "#assets/hiscore-icons.json";
import misc from "#assets/misc-icons.json";
import largeSkills from "#assets/skill-icons-large.json";
import skills from "#assets/skills-icons.json";

/**
 * Looks sprites up by name. Not every name the API knows has one. The build
 * makes files of them, see `iconFiles` in vite.config.ts.
 */
const sheet = (icons: Readonly<Record<string, string>>) => (name: string) => {
  const icon = icons[name];
  return icon?.startsWith("/assets/")
    ? icon
    : icon && `data:image/png;base64,${icon}`;
};

export const accountTypeIcon = sheet(accountTypes);
export const caMonsterIcon = sheet(caMonsters);
export const clanRankIcon = sheet(clanRanks);
export const clueScrollIcon = sheet(clueScrolls);
export const clogRankIcon = sheet(clogRanks);
export const caTierIcon = sheet(caTiers);
export const hiscoreIcon = sheet(hiscores);
export const miscIcon = sheet(misc);
export const skillIcon = sheet(skills);
export const largeSkillIcon = sheet(largeSkills);
