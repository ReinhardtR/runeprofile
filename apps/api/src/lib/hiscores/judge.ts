import {
  HiscoreData,
  SKILLS,
  getHiscoreBossKillCounts,
} from "@runeprofile/runescape";

// Nobody gains more than this. The first part is for skills that are quick to
// buy, the second for playing day and night.
const MAX_XP_AT_ONCE = 40_000_000;
const MAX_XP_PER_HOUR = 150_000;

// Of 700 players in December 2026, none had more than 802 in a skill they had
// no rank in.
const MAX_UNRANKED_XP = 5_000;

export type Judgement =
  /** `skills` can be empty: kill counts are compared when they are stored. */
  | {
      result: "theirs";
      skills: { name: string; xp: number }[];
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
  const skills: { name: string; xp: number }[] = [];
  let gained = 0;

  for (const { name, xp } of hiscores.skills) {
    if (!SKILLS.includes(name)) continue;
    const oldXp = known.get(name) ?? 0;
    // Without a rank there is -1, which only says that it's not much.
    if (xp <= 0 && oldXp <= MAX_UNRANKED_XP) continue;
    // XP never drops.
    if (xp < oldXp) return { result: "less_xp" };
    if (xp > oldXp) {
      skills.push({ name, xp });
      gained += xp - oldXp;
    }
  }

  if (gained > MAX_XP_AT_ONCE + MAX_XP_PER_HOUR * hoursSince)
    return { result: "too_much_xp" };
  return {
    result: "theirs",
    skills,
    killCounts: getHiscoreBossKillCounts(hiscores),
  };
}
