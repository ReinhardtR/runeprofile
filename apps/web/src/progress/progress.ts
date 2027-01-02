import { Function } from "effect";

import type { Progress as ProgressData } from "@runeprofile/contract/site/profiles";
import { getKcBossName } from "@runeprofile/runescape/kc-milestones";
import { MAX_SKILL_LEVEL, SKILLS } from "@runeprofile/runescape/skills";
import { LEVELS_XP, getLevelFromXP } from "@runeprofile/runescape/xp";
import { formatAmount } from "@runeprofile/ui/numbers";

import { type DayRange, formatDuration, isWithin } from "./days.ts";
import { toEvents } from "./events.ts";
import { toLog } from "./log.ts";
import type { ProgressSearch } from "./search.ts";
import { type Series, addUp, summaryOf } from "./series.ts";

/** What the page shows, worked out once for each answer of the API. */
export const progressOf = Function.memoize((data: ProgressData) => {
  const { today, trackedSince } = data;
  // The first totals are all we know of that day, so gains start on the next.
  const since = trackedSince === null ? null : trackedSince + 1;
  const toSeries =
    (kind: Series["kind"], labelOf: (name: string) => string) =>
    ({ name, total, gains }: ProgressData["skills"][number]): Series => ({
      id: name,
      label: labelOf(name),
      kind,
      total,
      gains,
      backlog: [],
      since,
    });

  const skills = data.skills.map(toSeries("xp", Function.identity));
  const bosses = data.bosses.map(toSeries("kills", getKcBossName));
  const log = toLog(data.collectionLog);
  const events = toEvents(data.events);
  return {
    today,
    trackedSince,
    /** The oldest thing we know. */
    firstDay: Math.min(
      trackedSince ?? today,
      log.all.since ?? today,
      events.at(-1)?.day ?? today,
    ),
    skills,
    bosses,
    // One we have no XP for is still level 1.
    totalLevel:
      SKILLS.length -
      skills.length +
      skills.reduce((sum, { total }) => sum + getLevelFromXP(total), 0),
    xp: addUp(skills, { label: "All skills", kind: "xp", since }),
    kills: addUp(bosses, { label: "All bosses", kind: "kills", since }),
    log,
    events,
  };
});
export type Progress = ReturnType<typeof progressOf>;

export const seriesOf = (progress: Progress, view: ProgressSearch["view"]) => {
  switch (view) {
    case "kills":
      return { all: progress.kills, parts: progress.bosses };
    case "log":
      return { all: progress.log.all, parts: progress.log.sections };
    default:
      return { all: progress.xp, parts: progress.skills };
  }
};

/** Longer than this without gains is worth telling. */
const LONG_AGO = 14;

/**
 * XP and kills count on the day they reach us. After a long time without any,
 * the first can be from the whole time in between. Returns the day of that and the
 * last one before it, for the longest time.
 */
export const lateGainIn = (
  { xp, trackedSince }: Pick<Progress, "xp" | "trackedSince">,
  range: DayRange,
) => {
  if (trackedSince === null) return undefined;
  let before = trackedSince;
  let late: { readonly day: number; readonly before: number } | undefined;
  for (const [day] of xp.gains) {
    const longest = late ? late.day - late.before : LONG_AGO - 1;
    if (isWithin({ day }, range) && day - before > longest) {
      late = { day, before };
    }
    before = day;
  }
  return late;
};

/** With fewer days than this, how fast someone goes says too little. */
const MIN_DAYS_FOR_PACE = 7;

/** The next level to look forward to: any up to 90, then only 99. */
export const nextLevelOf = (
  skill: Series,
  progress: Pick<Progress, "xp" | "trackedSince">,
  /** The period up to today, to see how fast they go now. */
  latest: DayRange,
) => {
  const level = getLevelFromXP(skill.total);
  const next = level >= 90 ? MAX_SKILL_LEVEL : level + 1;
  const xpNeeded = LEVELS_XP[next - 1];
  if (level >= MAX_SKILL_LEVEL || xpNeeded === undefined) return undefined;
  const xpLeft = xpNeeded - skill.total;
  const { days, perDay } = summaryOf(skill, latest);
  const hasPace =
    days >= MIN_DAYS_FOR_PACE && perDay > 0 && !lateGainIn(progress, latest);
  const daysLeft = hasPace ? xpLeft / perDay : Infinity;
  const duration = formatDuration(daysLeft);
  return {
    level: next,
    xpLeft,
    daysLeft,
    text: duration ? `in ${duration}` : `${formatAmount(xpLeft)} XP to go`,
  };
};
