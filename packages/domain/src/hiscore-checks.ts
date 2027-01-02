import { DateTime, Duration, Number } from "effect";

import { getHiscoreBossKillCounts } from "@runeprofile/runescape/kc-milestones";
import { SKILLS } from "@runeprofile/runescape/skills";

import type { HiscoreEntry } from "./hiscores.ts";
import type { Change, Numbers, Progress } from "./progress.ts";

/** Without one of the skills they changed, and it's better to stop then. */
export const hasAllSkills = ({ skills }: HiscoreEntry) => {
  const names = new Set(skills.map(({ name }) => name));
  return SKILLS.every((name) => names.has(name));
};

/**
 * Nobody gains more. The first part is for skills that are quick to buy, the
 * second for playing day and night.
 */
const MAX_XP_AT_ONCE = 40_000_000;
const MAX_XP_PER_HOUR = 150_000;

export const isMoreXpThanPossible = (gained: number, hours: number) =>
  gained > MAX_XP_AT_ONCE + MAX_XP_PER_HOUR * hours;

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
      /**
       * The ones of those that they gained. There is no telling when they
       * trained a skill that we never heard of.
       */
      readonly gained: ReadonlyArray<Change<string>>;
      /** By their name on the hiscores. */
      readonly killCounts: Numbers;
    }
  /** Someone else has the name now, or we have wrong numbers. */
  | { readonly result: "less_xp" | "too_much_xp" };

/**
 * Compares the hiscores with what we have. Only for numbers that are at least a
 * day old: the hiscores lag behind until a player logs out.
 */
export const judgeEntry = (
  hiscores: HiscoreEntry,
  saved: Progress["skills"],
  /** How old our numbers are. */
  hours: number,
): Verdict => {
  const known = new Map(saved.map(({ name, xp }) => [name, xp]));
  const skills: Array<Change<string>> = [];
  for (const { name, xp: to } of hiscores.skills) {
    if (!SKILLS.includes(name)) continue;
    const from = known.get(name) ?? 0;
    // Without a rank there is -1, which only says that it's not much.
    if (to <= 0 && from <= MAX_UNRANKED_XP) continue;
    if (to < from) return { result: "less_xp" };
    if (to > from) skills.push({ id: name, from, to });
  }
  const gained = skills.filter(({ id }) => known.has(id));
  const gainedXp = Number.sumAll(gained.map(({ from, to }) => to - from));
  return isMoreXpThanPossible(gainedXp, hours)
    ? { result: "too_much_xp" }
    : {
        result: "theirs",
        skills,
        gained,
        killCounts: getHiscoreBossKillCounts(hiscores),
      };
};

/** In days. */
export const DAYS_BETWEEN_CHECKS = 7;
/**
 * What is older when we find out is no news anymore. A week, and time for the
 * weekly check to have its turn.
 */
export const MAX_NEWS_AGE_DAYS = DAYS_BETWEEN_CHECKS + 1;
/** Players we haven't seen for longer are only checked when someone looks. */
export const FORGOTTEN_AFTER_DAYS = 90;

interface LastTimes {
  readonly synced: DateTime.Utc;
  /** The last check that found a gain. */
  readonly gained: DateTime.Utc | null;
}

const daysBetween = (from: DateTime.Utc, to: DateTime.Utc) =>
  Duration.toDays(DateTime.distance(from, to));

/**
 * When a player gets the check after this one, or null when they don't by
 * themselves. It takes longer the longer they gained nothing, however many
 * checks that were.
 */
export const nextCheckAfter = (
  check: DateTime.Utc,
  { synced, gained }: LastTimes,
): DateTime.Utc | null => {
  // The first check comes about a week after a sync.
  const firstCheck = DateTime.add(synced, { days: DAYS_BETWEEN_CHECKS });
  const idleSince =
    gained === null ? firstCheck : DateTime.max(firstCheck, gained);
  const idleDays = Math.round(daysBetween(idleSince, check));
  const days =
    idleDays < DAYS_BETWEEN_CHECKS
      ? DAYS_BETWEEN_CHECKS
      : idleDays < 3 * DAYS_BETWEEN_CHECKS
        ? 14
        : 30;

  const next = DateTime.add(check, { days });
  const seen = gained === null ? synced : DateTime.max(synced, gained);
  return daysBetween(seen, next) > FORGOTTEN_AFTER_DAYS ? null : next;
};

/** The hiscores say so too when they have a bad moment, so ask a few times. */
const MINUTES_AFTER_MISS = [1, 2, 4, 8];

/** How long until a player who wasn't found gets another try, if any. */
export const minutesAfterMiss = (misses: number): number | null =>
  MINUTES_AFTER_MISS[misses - 1] ?? null;
