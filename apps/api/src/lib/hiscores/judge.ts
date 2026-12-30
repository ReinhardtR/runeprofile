import {
  HiscoreData,
  SKILLS,
  getHiscoreBossKillCounts,
} from "@runeprofile/runescape";

import type { ProfileUpdates } from "~/lib/profiles/get-profile-updates";

// Nobody gains more than this. The first part is for skills that are quick to
// buy, the second for playing day and night.
const MAX_XP_AT_ONCE = 40_000_000;
const MAX_XP_PER_HOUR = 150_000;

export type Judgement =
  /** `skills` can be empty: kill counts are compared when they are stored. */
  | {
      result: "theirs";
      skills: ProfileUpdates["skills"];
      /** Skills we had no XP for. There is no telling when they trained them. */
      newSkills: ProfileUpdates["skills"];
      killCounts: Record<string, number>;
    }
  /** Someone else has the name now, or we have wrong numbers. */
  | { result: "less_xp" | "too_much_xp" };

/**
 * Compares the hiscores with what we have. Only for numbers that are at least a
 * day old: the hiscores lag behind until a player logs out.
 */
export function judgeHiscores(
  hiscores: HiscoreData,
  stored: Array<{ name: string; xp: number }>,
  hoursSince: number,
): Judgement {
  const known = new Map(stored.map(({ name, xp }) => [name, xp]));
  const skills: ProfileUpdates["skills"] = [];
  const newSkills: ProfileUpdates["skills"] = [];
  let gained = 0;

  for (const { name, xp } of hiscores.skills) {
    // Below the lowest rank there is -1: that says nothing.
    if (!SKILLS.includes(name) || xp <= 0) continue;
    const oldXp = known.get(name);
    if (oldXp === undefined) {
      newSkills.push({ name, xp, oldXp: 0 });
    } else if (xp < oldXp) {
      // XP never drops.
      return { result: "less_xp" };
    } else if (xp > oldXp) {
      skills.push({ name, xp, oldXp });
      gained += xp - oldXp;
    }
  }

  if (gained > MAX_XP_AT_ONCE + MAX_XP_PER_HOUR * hoursSince)
    return { result: "too_much_xp" };
  return {
    result: "theirs",
    skills,
    newSkills,
    killCounts: getHiscoreBossKillCounts(hiscores),
  };
}
