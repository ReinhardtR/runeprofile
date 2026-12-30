import type { Sync } from "@runeprofile/contract/site/plugin";
import { groupSizeOf } from "@runeprofile/domain/progress";
import { resolveAccountType } from "@runeprofile/runescape/account-types";
import { readClientVariables } from "@runeprofile/runescape/client-variables";

/** What a plugin sent, of whatever version it is. */
export const reportOf = ({
  hardcoreMain,
  varps,
  varbits,
  clan,
  gimGroupSize,
  ...sync
}: Sync) => {
  const variables = readClientVariables({
    ...(varps && { varps }),
    ...(varbits && { varbits }),
  });
  const accountType = resolveAccountType(sync.accountType, hardcoreMain);
  return {
    ...sync,
    accountType,
    groupSize: groupSizeOf(accountType, gimGroupSize),
    clan: clan && {
      name: clan.name || null,
      rank: clan.name ? clan.rank : null,
      icon: clan.name ? clan.icon : null,
      title: (clan.name && clan.title) || null,
      joinedOn: clan.joinedOn ?? null,
      owner: clan.owner ?? null,
    },
    killCounts: { ...sync.killCounts, ...variables.killCounts },
    achievementDiaryTiers:
      variables.achievementDiaryTiers.length > 0
        ? variables.achievementDiaryTiers
        : sync.achievementDiaryTiers,
    combatAchievementVarps: {
      ...sync.combatAchievementVarps,
      ...variables.combatAchievementVarps,
    },
  };
};
export type PlayerReport = ReturnType<typeof reportOf>;
