import { ACHIEVEMENT_DIARIES } from "./achievement-diaries.ts";
import { COLLECTION_LOG_TABS } from "./collection-log.ts";
import { COMBAT_ACHIEVEMENT_VARPS } from "./combat-achievements.ts";

/**
 * Client variables (varps and varbits) by id. The plugin sends the raw value of
 * every id listed below, without knowing what it means: that is decided here, so
 * tracking something new the client holds takes no plugin release.
 */
export type ClientVariables = {
  varps?: Record<string, number>;
  varbits?: Record<string, number>;
};

/** Kill counts held by the client, by the key they are stored as. */
const KILL_COUNT_SOURCES = COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
  .flatMap((page) => page.counters ?? [])
  .flatMap(({ keys, source }) =>
    keys?.[0] && source ? [{ key: keys[0], source }] : [],
  );

export const CLIENT_KILL_COUNT_KEYS: ReadonlySet<string> = new Set(
  KILL_COUNT_SOURCES.map(({ key }) => key),
);

export const TRACKED_VARPS: number[] = [
  ...COMBAT_ACHIEVEMENT_VARPS,
  ...KILL_COUNT_SOURCES.flatMap(({ source }) =>
    "varp" in source ? [source.varp] : [],
  ),
];

export const TRACKED_VARBITS: number[] = [
  ...ACHIEVEMENT_DIARIES.flatMap((diary) => diary.varbits),
  ...KILL_COUNT_SOURCES.flatMap(({ source }) =>
    "varbit" in source ? [source.varbit] : [],
  ),
];

/** What the variables mean. Only holds what was sent, and ignores unknown ids. */
export function readClientVariables({ varps, varbits }: ClientVariables) {
  const combatAchievementVarps = Object.fromEntries(
    COMBAT_ACHIEVEMENT_VARPS.flatMap((id) => {
      const value = varps?.[id];
      return value === undefined ? [] : [[id, value]];
    }),
  );

  const achievementDiaryTiers = ACHIEVEMENT_DIARIES.flatMap((diary) =>
    diary.varbits.flatMap((id, tierIndex) => {
      const completedCount = varbits?.[id];
      return completedCount === undefined
        ? []
        : [{ areaId: diary.id, tierIndex, completedCount }];
    }),
  );

  const killCounts = Object.fromEntries(
    KILL_COUNT_SOURCES.flatMap(({ key, source }) => {
      const count =
        "varp" in source ? varps?.[source.varp] : varbits?.[source.varbit];
      // 0 can also mean the client has not received it yet
      return count && count > 0 ? [[key, count]] : [];
    }),
  );

  return { combatAchievementVarps, achievementDiaryTiers, killCounts };
}
