import {
  type CombatAchievementAccount,
  type CombatAchievementTask,
  decodeCombatAchievements,
  getCombatAchievementTasksForAccount,
} from "@runeprofile/runescape";

import type { Profile } from "../../api/Profile.ts";

export interface CaProgress {
  /** Without the ones the account is exempt from, as in-game. */
  readonly tasks: ReadonlyArray<CombatAchievementTask>;
  readonly completed: ReadonlySet<number>;
  readonly completedCount: number;
}

export const caAccount = (profile: Profile): CombatAchievementAccount => ({
  accountTypeId: profile.accountType.id,
  gimGroupSize: profile.gimGroupSize,
});

export const caProgress = (profile: Profile): CaProgress => {
  const tasks = getCombatAchievementTasksForAccount(caAccount(profile));
  const varps = profile.combatAchievementVarps;
  const completed = new Set(varps ? decodeCombatAchievements(varps) : []);
  return {
    tasks,
    completed,
    completedCount: tasks.filter((task) => completed.has(task.index)).length,
  };
};
