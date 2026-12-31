import accountTypes from "../../../apps/site/src/assets/account-type-icons.json" with { type: "json" };
import clanRanks from "../../../apps/site/src/assets/clan-rank-icons.json" with { type: "json" };
import caTiers from "../../../apps/site/src/assets/combat-achievement-tier-icons.json" with { type: "json" };
import hiscores from "../../../apps/site/src/assets/hiscore-icons.json" with { type: "json" };
import misc from "../../../apps/site/src/assets/misc-icons.json" with { type: "json" };
import skills from "../../../apps/site/src/assets/skill-icons-large.json" with { type: "json" };

/**
 * Looks sprites up by name. Not every name the API knows has one. The build of
 * the site makes files of them, see `iconFiles` in its vite.config.ts.
 */
export const sheet =
  (icons: Readonly<Record<string, string>>) => (name: string) => {
    const icon = icons[name];
    return icon?.startsWith("/assets/")
      ? icon
      : icon && `data:image/png;base64,${icon}`;
  };

export const accountTypeIcon = sheet(accountTypes);
export const clanRankIcon = sheet(clanRanks);
export const caTierIcon = sheet(caTiers);
export const hiscoreIcon = sheet(hiscores);
export const miscIcon = sheet(misc);
export const skillIcon = sheet(skills);
