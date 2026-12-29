import {
  CombatAchievementAccount,
  decodeCombatAchievements,
  getCombatAchievementTasksForAccount,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";

/**
 * The tasks that apply to an account and which of them are done. Tasks the
 * account is exempt from (e.g. 5-scale tasks for smaller Group Ironman groups)
 * are left out, as they are in-game.
 */
export function getCombatAchievementProgress(
  varps: Profile["combatAchievementVarps"],
  account: CombatAchievementAccount,
) {
  const tasks = getCombatAchievementTasksForAccount(account);
  const completed = new Set(varps ? decodeCombatAchievements(varps) : []);
  return {
    tasks,
    completed,
    completedCount: tasks.filter((task) => completed.has(task.index)).length,
  };
}

export type CombatAchievementProgress = ReturnType<
  typeof getCombatAchievementProgress
>;
