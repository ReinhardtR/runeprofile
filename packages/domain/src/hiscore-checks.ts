import { getHiscoreBossKillCounts } from "@runeprofile/runescape/kc-milestones";
import { SKILLS } from "@runeprofile/runescape/skills";

import type { Hiscores } from "./hiscores.ts";
import type { Change, Numbers, Progress } from "./progress.ts";

/** Without one of the skills they changed, and it's better to stop then. */
export const hasAllSkills = ({ skills }: Hiscores) => {
  const names = new Set(skills.map(({ name }) => name));
  return SKILLS.every((name) => names.has(name));
};

/**
 * Nobody gains more. The first part is for skills that are quick to buy, the
 * second for playing day and night.
 */
const MAX_XP_AT_ONCE = 40_000_000;
const MAX_XP_PER_HOUR = 150_000;

/**
 * Of 700 players in December 2026, none had more than 802 in a skill they had
 * no rank in.
 */
const MAX_UNRANKED_XP = 5_000;

export type Verdict =
  | {
      readonly result: "theirs";
      /** What went up. */
      readonly skills: ReadonlyArray<Change<string>>;
      /** By their name on the hiscores. */
      readonly killCounts: Numbers;
    }
  /** Someone else has the name now, or we have wrong numbers. */
  | { readonly result: "less_xp" | "too_much_xp" };

/**
 * Compares the hiscores with what we have. Only for numbers that are at least a
 * day old: the hiscores lag behind until a player logs out.
 */
export const judge = (
  hiscores: Hiscores,
  saved: Progress["skills"],
  /** How old our numbers are. */
  hours: number,
): Verdict => {
  const known = new Map(saved.map(({ name, xp }) => [name, xp]));
  const skills: Array<Change<string>> = [];
  let gained = 0;
  for (const { name, xp: to } of hiscores.skills) {
    if (!SKILLS.includes(name)) continue;
    const from = known.get(name) ?? 0;
    // Without a rank there is -1, which only says that it's not much.
    if (to <= 0 && from <= MAX_UNRANKED_XP) continue;
    if (to < from) return { result: "less_xp" };
    if (to > from) {
      skills.push({ id: name, from, to });
      gained += to - from;
    }
  }
  return gained > MAX_XP_AT_ONCE + MAX_XP_PER_HOUR * hours
    ? { result: "too_much_xp" }
    : {
        result: "theirs",
        skills,
        killCounts: getHiscoreBossKillCounts(hiscores),
      };
};

/** In days. */
export const WEEKLY = 7;
const MONTHLY = 30;
/**
 * What is older when we find out is no news anymore. A week, and time for the
 * weekly check to have its turn.
 */
export const MAX_NEWS_AGE_DAYS = WEEKLY + 1;
/** Players we haven't seen for longer are only checked when someone looks. */
export const FORGOTTEN_AFTER_DAYS = 90;

/** All in days ago. */
interface LastTimes {
  /** Their last sync, or the last gain on the hiscores. */
  readonly seen: number;
  /** The last check that was about them. Null when they synced since. */
  readonly checked: number | null;
}

/**
 * How many days until the next check. Null is never, by itself. Waits twice as
 * long as it already took without a gain, however many checks that were.
 */
export const waitAfter = ({ seen, checked }: LastTimes): number | null => {
  if (seen > FORGOTTEN_AFTER_DAYS) return null;
  if (seen > MONTHLY) return MONTHLY;
  return Math.min(Math.max(Math.round(checked ?? 0) * 2, WEEKLY), MONTHLY);
};

/** The hiscores say so too when they have a bad moment, so ask a few times. */
const MINUTES_AFTER_MISS = [1, 2, 4, 8];

/** How long until a player who wasn't found gets another try, if any. */
export const minutesAfterMiss = (misses: number): number | null =>
  MINUTES_AFTER_MISS[misses - 1] ?? null;
