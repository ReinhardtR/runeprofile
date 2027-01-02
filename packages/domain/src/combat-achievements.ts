import { Schema } from "effect";

import {
  type CombatAchievementAccount,
  calculateCombatAchievementPoints,
  decodeCombatAchievements,
  deriveCombatAchievementTierCounts,
  getCombatAchievementTierReached,
} from "@runeprofile/runescape/combat-achievements";

/** As saved. */
export const SavedCombatAchievements = Schema.Struct({
  /** The game's own variables, with a bit for every task. Null when unknown. */
  varps: Schema.NullOr(Schema.Record(Schema.String, Schema.Finite)),
  /** From plugin versions that didn't send those. */
  tiers: Schema.Array(
    Schema.Struct({ id: Schema.Finite, completedCount: Schema.Finite }),
  ),
});
export interface SavedCombatAchievements extends Schema.Schema.Type<
  typeof SavedCombatAchievements
> {}

/** The points can't be known without the tasks. */
export const combatAchievementsOf = (
  { varps, tiers }: SavedCombatAchievements,
  account: CombatAchievementAccount,
) => {
  if (varps === null) return { tiers, points: null, tierReached: null };
  const tasks = decodeCombatAchievements(varps);
  const points = calculateCombatAchievementPoints(tasks, account);
  return {
    tiers: deriveCombatAchievementTierCounts(tasks, account),
    points,
    tierReached: getCombatAchievementTierReached(points, account),
  };
};
