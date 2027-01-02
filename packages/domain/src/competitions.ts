import { Array, Number, Order, Schema } from "effect";

import {
  METRIC_NAMES,
  SKILL_METRICS,
  isBossMetric,
} from "@runeprofile/runescape/history-metrics";

import { isMoreXpThanPossible } from "./hiscore-checks.ts";
import type { HiscoreEntry } from "./hiscores.ts";
import type { Numbers, Progress } from "./progress.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** In the order of the metrics of a competition. Null is unknown, never 0. */
export const Totals = Schema.Array(Schema.NullOr(Schema.Finite));
export type Totals = typeof Totals.Type;

/** XP or kills, by the number of their metric. */
export const metricsNamed = (
  names: ReadonlyArray<string>,
): ReadonlyArray<number> =>
  [...METRIC_NAMES].flatMap(([metric, name]) =>
    names.includes(name) ? [metric] : [],
  );

export const namesOfMetrics = (
  metrics: ReadonlyArray<number>,
): ReadonlyArray<string> =>
  metrics.flatMap((metric) => METRIC_NAMES.get(metric) ?? []);

export const ALL_SKILLS = Object.keys(SKILL_METRICS);

export const isAboutBosses = (metrics: ReadonlyArray<number>) =>
  metrics.some(isBossMetric);

/** XP and kills don't add up. */
export const canBeAddedUp = (metrics: ReadonlyArray<number>) =>
  metrics.length > 0 &&
  (metrics.every(isBossMetric) || !metrics.some(isBossMetric));

/**
 * What a profile has. A skill can be known to be 0. A boss that isn't there can
 * be one that nobody counted.
 */
export const totalsOfProfile = (
  metrics: ReadonlyArray<number>,
  player: {
    readonly skills: Progress["skills"];
    /** By their name on the hiscores. */
    readonly killCounts: Numbers;
  },
): Totals => {
  const xp = new Map(player.skills.map(({ name, xp }) => [name, xp]));
  return metrics.map((metric) => {
    const name = METRIC_NAMES.get(metric) ?? "";
    return isBossMetric(metric)
      ? player.killCounts[name] || null
      : (xp.get(name) ?? null);
  });
};

/**
 * What the hiscores have. They say -1 about who hasn't logged in since they
 * count what has no rank. That's less than 5 kills, or hardly any XP.
 */
export const totalsOfEntry = (
  metrics: ReadonlyArray<number>,
  { skills, activities }: HiscoreEntry,
): Totals => {
  const numbers = new Map([
    ...skills.map(({ name, xp }) => [name, xp] as const),
    ...activities.map(({ name, score }) => [name, score] as const),
  ]);
  return metrics.map((metric) => {
    const total = numbers.get(METRIC_NAMES.get(metric) ?? "");
    return total === undefined ? null : Math.max(0, total);
  });
};

/** A plugin has this long to say what a player had at a moment. */
export const SYNC_WINDOW = 5 * MINUTE;
/** The hiscores are behind until a player logs out. So ask again after this. */
export const BEHIND_FOR = 65 * MINUTE;
/**
 * The game logs everyone out after 6 hours. Before that, less on the hiscores
 * proves nothing: a sync can go missing, and not every plugin does it by itself.
 */
export const LONGEST_SESSION = 6 * HOUR + 5 * MINUTE;
/** Anything later says less about a moment than older numbers that are nearer. */
const SOON = HOUR;

/** More than this is no news of a player, but what their plugin didn't know. */
const mostGainedIn = (metric: number, hours: number) =>
  isBossMetric(metric) ? 100 * hours : 1_000_000 * (1 + hours);

export const StartSource = Schema.Literals([
  /** A sync around the start. */
  "plugin",
  /** After the start. */
  "hiscores",
  /** What we had by then, that can be old. */
  "known",
]);
export type StartSource = typeof StartSource.Type;

export const TotalsSource = Schema.Literals(["plugin", "hiscores"]);
export type TotalsSource = typeof TotalsSource.Type;

/** How someone is doing in a competition. Times are in milliseconds. */
export interface Standing {
  /** The start, or when they joined later. */
  readonly countsFrom: number;
  readonly startTotals: Totals;
  readonly startAt: number | null;
  readonly startSource: StartSource | null;
  readonly totals: Totals;
  readonly totalsAt: number | null;
  readonly totalsSource: TotalsSource | null;
  /** When the hiscores last had nothing against these totals. */
  readonly confirmedAt: number | null;
}

/** What someone had at a time. */
export interface Reading {
  readonly at: number;
  readonly totals: Totals;
}

interface Known extends Reading {
  readonly isSync: boolean;
}

const merge = (
  a: Totals,
  b: Totals,
  pick: (a: number, b: number) => number,
): Totals =>
  a.map((left, i) => {
    const right = b[i] ?? null;
    if (left === null) return right;
    return right === null ? left : pick(left, right);
  });
const highest = (a: Totals, b: Totals) => merge(a, b, Math.max);

const isLowerSomewhere = (totals: Totals, than: Totals) =>
  totals.some((total, i) => total !== null && total < (than[i] ?? 0));

const isEmpty = (totals: Totals) => totals.every((total) => total === null);

const distance = (a: number, b: number) => Math.abs(a - b);

/** With what we know when it starts. */
export const beginWith = (
  countsFrom: number,
  metrics: ReadonlyArray<number>,
  known: Known | null,
): Standing => {
  const isKnown = known !== null && !isEmpty(known.totals);
  const isPrecise =
    isKnown && known.isSync && distance(known.at, countsFrom) <= SYNC_WINDOW;
  const totals = isKnown ? known.totals : metrics.map(() => null);
  return {
    countsFrom,
    startTotals: totals,
    startAt: isKnown ? known.at : null,
    startSource: isPrecise ? "plugin" : isKnown ? "known" : null,
    totals,
    totalsAt: isKnown ? known.at : null,
    totalsSource: isKnown ? "plugin" : null,
    confirmedAt: null,
  };
};

/** From a sync in the minutes after the end, or the hiscores after those. */
const hasLastTotals = ({ totalsAt }: Standing, endsAt: number) =>
  totalsAt !== null && totalsAt >= endsAt;

export const isEnding = (now: number, endsAt: number) =>
  now >= endsAt && now <= endsAt + SYNC_WINDOW;

/** With what the plugin sent. */
export const afterSync = (
  standing: Standing,
  { at, totals }: Reading,
  endsAt: number,
): Standing => {
  if (at > endsAt + SYNC_WINDOW || hasLastTotals(standing, endsAt)) {
    return standing;
  }
  if (isEmpty(totals)) return standing;
  const { countsFrom, startAt, startSource, startTotals } = standing;
  const isNearStart = distance(at, countsFrom) <= SYNC_WINDOW;
  const isBetterStart =
    at < endsAt &&
    isNearStart &&
    (startSource !== "plugin" ||
      startAt === null ||
      distance(at, countsFrom) < distance(startAt, countsFrom));
  const start = isBetterStart
    ? {
        startTotals: highest(startTotals, totals),
        startAt: at,
        startSource: "plugin" as const,
      }
    : withUnknownStart(standing, { at, totals }, "known", endsAt);
  return {
    ...standing,
    ...start,
    totals: highest(highest(standing.totals, totals), start.startTotals),
    totalsAt: Math.max(standing.totalsAt ?? at, at),
    totalsSource: "plugin",
  };
};

/** Nobody knows when they got the first number we hear, so it starts there. */
const withUnknownStart = (
  { startTotals, startAt, startSource }: Standing,
  { at, totals }: Reading,
  source: StartSource,
  endsAt: number,
) =>
  at >= endsAt
    ? { startTotals, startAt, startSource }
    : {
        startTotals: startTotals.map((total, i) => total ?? totals[i] ?? null),
        startAt: startAt ?? at,
        startSource: startSource ?? source,
      };

/** Whether late numbers say more about a moment than the older ones we have. */
const isSoonEnough = (at: number, moment: number, older: number | null) =>
  older === null || at - moment <= Math.max(SOON, moment - older);

/** What their plugin said about the start, or else after it. */
const heardSinceStart = ({
  countsFrom,
  startAt,
  startSource,
  startTotals,
  totals,
  totalsAt,
  totalsSource,
}: Standing): Reading | null =>
  startSource === "plugin"
    ? { at: startAt ?? countsFrom, totals: startTotals }
    : totalsSource === "plugin" && totalsAt !== null && totalsAt > countsFrom
      ? { at: totalsAt, totals }
      : null;

/**
 * What they started with, by hiscores that we asked soon after it. A plugin can
 * have missed what was done on a phone, and a sync can be made up.
 */
const startOnHiscores = (
  { startTotals }: Standing,
  found: Reading,
  heard: Reading | null,
  metrics: ReadonlyArray<number>,
): Totals =>
  metrics.map((metric, i) => {
    const ours = startTotals[i] ?? null;
    const theirs = found.totals[i] ?? null;
    if (theirs === null) return ours;
    const said = heard?.totals[i] ?? null;
    // They played on since, and that isn't part of what they started with.
    const isGained =
      heard !== null &&
      said !== null &&
      theirs - said <= mostGainedIn(metric, (found.at - heard.at) / HOUR);
    return Math.max(ours ?? 0, isGained ? Math.min(theirs, said) : theirs);
  });

export type HiscoresVerdict =
  /** They had nothing against it, or the lower number counts now. */
  | "confirmed"
  /** They have less, but the player can still be logged in. */
  | "too_early"
  /** Someone else has the name now. */
  | "someone_else";

const gainedXp = (
  metrics: ReadonlyArray<number>,
  from: Totals,
  to: Totals,
): number =>
  isAboutBosses(metrics)
    ? 0
    : Number.sumAll(
        metrics.map((_, i) => {
          const before = from[i] ?? null;
          return before === null ? 0 : Math.max(0, (to[i] ?? 0) - before);
        }),
      );

const isOfSomeoneElse = (
  { totals, totalsAt, totalsSource }: Standing,
  found: Reading,
  metrics: ReadonlyArray<number>,
) => {
  const hours = totalsAt === null ? 0 : (found.at - totalsAt) / HOUR;
  return (
    // They never go down there.
    (totalsSource === "hiscores" && isLowerSomewhere(found.totals, totals)) ||
    isMoreXpThanPossible(gainedXp(metrics, totals, found.totals), hours)
  );
};

/** Whether these are kills that their plugin didn't hear of: on a phone. */
const hasMissed = (
  { totalsAt, totalsSource }: Standing,
  metric: number,
  kills: number,
  at: number,
) =>
  isBossMetric(metric) &&
  totalsSource === "plugin" &&
  kills > mostGainedIn(metric, (at - (totalsAt ?? at)) / HOUR);

/** With what the hiscores say. */
export const afterHiscores = (
  standing: Standing,
  found: Reading,
  {
    metrics,
    endsAt,
  }: { readonly metrics: ReadonlyArray<number>; readonly endsAt: number },
): { readonly standing: Standing; readonly verdict: HiscoresVerdict } => {
  const { at } = found;
  const { countsFrom, startAt, startSource, startTotals, totalsAt } = standing;
  const isOver = at >= endsAt;
  const isStart =
    !isOver &&
    !isEmpty(found.totals) &&
    startSource !== "hiscores" &&
    isSoonEnough(at, countsFrom, startAt);
  const heard = isStart ? heardSinceStart(standing) : null;
  // Who just synced with that name has it.
  if (heard === null && isOfSomeoneElse(standing, found, metrics)) {
    return { standing, verdict: "someone_else" };
  }
  const better = isStart
    ? startOnHiscores(standing, found, heard, metrics)
    : null;
  const start =
    better &&
    (startSource !== "plugin" || isLowerSomewhere(startTotals, better))
      ? { startTotals: better, startAt: at, startSource: "hiscores" as const }
      : withUnknownStart(standing, found, "hiscores", endsAt);

  const mayRaise =
    !isOver ||
    (!hasLastTotals(standing, endsAt) && isSoonEnough(at, endsAt, totalsAt));
  const mayLower = at >= (totalsAt ?? -Infinity) + LONGEST_SESSION;
  const counted = standing.totals.map((ours, i) => {
    const theirs = found.totals[i] ?? null;
    if (theirs === null) return ours;
    if (ours === null) return mayRaise ? theirs : null;
    if (theirs < ours) return mayLower ? theirs : ours;
    return mayRaise || hasMissed(standing, metrics[i] ?? 0, theirs - ours, at)
      ? theirs
      : ours;
  });
  const isConfirmed =
    mayLower || !isLowerSomewhere(found.totals, standing.totals);
  const isAllTheirs =
    !isEmpty(found.totals) &&
    counted.every((total, i) => total === (found.totals[i] ?? null));
  return {
    standing: {
      ...standing,
      ...start,
      totals: highest(counted, start.startTotals),
      ...(isAllTheirs &&
        mayRaise && { totalsAt: at, totalsSource: "hiscores" as const }),
      confirmedAt: isConfirmed ? at : standing.confirmedAt,
    },
    verdict: isConfirmed ? "confirmed" : "too_early",
  };
};

/** By metric. Null when the start or the end of it isn't known. */
export const gainsOf = ({
  startTotals,
  totals,
}: Pick<Standing, "startTotals" | "totals">): Totals =>
  totals.map((total, i) => {
    const start = startTotals[i] ?? null;
    return total === null || start === null ? null : Math.max(0, total - start);
  });

/** Null for who we have no numbers of. */
export const gainedIn = (gains: Totals): number | null =>
  isEmpty(gains) ? null : Number.sumAll(gains.map((gain) => gain ?? 0));

export interface Place {
  /** Null for who we have no numbers of. They come last. */
  readonly gained: number | null;
  readonly username: string;
}

/** Most gained first, and then by name. */
export const byPlace: Order.Order<Place> = Order.combine(
  Order.mapInput(Order.flip(Order.Number), ({ gained }) => gained ?? -1),
  Order.mapInput(Order.String, ({ username }) => username.toLowerCase()),
);

/**
 * The same amount is the same rank, and then the next one skips: 1, 2, 2, 4.
 * Nobody has a rank for gaining nothing.
 */
export const rankPlayers = <Player extends Place>(
  players: ReadonlyArray<Player>,
): ReadonlyArray<Player & { readonly rank: number | null }> => {
  const before: { readonly rank: number; readonly gained: number | null } = {
    rank: 0,
    gained: 0,
  };
  const [, ranked] = Array.mapAccum(
    Array.sort(players, byPlace),
    before,
    (previous, player, index) => {
      const { gained } = player;
      const rank = gained === previous.gained ? previous.rank : index + 1;
      return [
        { rank, gained },
        { ...player, rank: gained === null || gained === 0 ? null : rank },
      ];
    },
  );
  return ranked;
};

/** After this nobody waits for the hiscores anymore. */
export const PROVISIONAL_FOR = DAY;

/** Whether the results can't change anymore. */
export const isFinal = (
  players: ReadonlyArray<
    Pick<Standing, "startTotals" | "totals" | "confirmedAt"> & {
      readonly isExcluded: boolean;
      /** They still have a check coming. */
      readonly isWaiting: boolean;
    }
  >,
  { endsAt, now }: { readonly endsAt: number; readonly now: number },
): boolean =>
  now >= endsAt + PROVISIONAL_FOR ||
  (now > endsAt + SYNC_WINDOW &&
    players
      .filter(({ isExcluded }) => !isExcluded)
      .every(
        (player) =>
          !player.isWaiting &&
          ((gainedIn(gainsOf(player)) ?? 0) === 0 ||
            (player.confirmedAt !== null && player.confirmedAt >= endsAt)),
      ));

/** What a competition asks the hiscores for, each once. */
export const Stage = Schema.Literals([
  "planned",
  "running",
  /** Who we haven't heard of for a day. */
  "half_day_left",
  /** Who gained something. */
  "two_hours_left",
  /** Everyone whose last totals aren't sure. */
  "ended",
]);
export type Stage = typeof Stage.Type;

/** Where it is by the clock. A short one skips the checks before its start. */
export const stageAt = (
  now: number,
  { startsAt, endsAt }: { readonly startsAt: number; readonly endsAt: number },
): Stage => {
  const isPast = (hours: number) =>
    endsAt - hours * HOUR > startsAt && now >= endsAt - hours * HOUR;
  if (now < startsAt) return "planned";
  if (now > endsAt + SYNC_WINDOW) return "ended";
  if (isPast(2)) return "two_hours_left";
  return isPast(12) ? "half_day_left" : "running";
};

export const MAX_DAYS_AHEAD = 90;
export const MAX_DAYS_LONG = 90;
export const MIN_HOURS_LONG = 1;
/** Running or planned, for one clan. */
export const MAX_OPEN = 3;
export const MAX_TITLE = 40;

export const TIME_PROBLEMS = {
  starts_in_the_past: "The start is in the past.",
  starts_too_late: `The start can be up to ${MAX_DAYS_AHEAD} days from now.`,
  ends_in_the_past: "The end is in the past.",
  too_short: `It has to take at least ${MIN_HOURS_LONG} hour.`,
  too_long: `It can take up to ${MAX_DAYS_LONG} days.`,
};

/** Why these times can't be, if so. */
export const problemWithTimes = (
  { startsAt, endsAt }: { readonly startsAt: number; readonly endsAt: number },
  { now, hasStarted }: { readonly now: number; readonly hasStarted: boolean },
): keyof typeof TIME_PROBLEMS | null => {
  if (!hasStarted && startsAt < now) return "starts_in_the_past";
  if (!hasStarted && startsAt > now + MAX_DAYS_AHEAD * DAY) {
    return "starts_too_late";
  }
  if (endsAt <= now) return "ends_in_the_past";
  if (endsAt - startsAt < MIN_HOURS_LONG * HOUR) return "too_short";
  return endsAt - startsAt > MAX_DAYS_LONG * DAY ? "too_long" : null;
};
