import { Record, Schema } from "effect";

import { CLIENT_KILL_COUNT_KEYS } from "@runeprofile/runescape/client-variables";
import {
  getBossKillCounts,
  getKcMilestonePassed,
} from "@runeprofile/runescape/kc-milestones";

import type { Activity } from "./activity.ts";
import { BossRecords } from "./boss-records.ts";
import type { Numbers } from "./progress.ts";

export const BossProgress = Schema.Struct({
  ...BossRecords.fields,
  /** By their name on the hiscores. Null when nothing looked at them yet. */
  highestKillCounts: Schema.NullOr(Schema.Record(Schema.String, Schema.Finite)),
});
export type BossProgress = typeof BossProgress.Type;

/** Players have 149 at most. The names come from the plugin, so from anyone. */
const MAX_BOSSES = 1000;

const add = (known: Numbers, reported: Numbers): Numbers => ({
  ...known,
  ...(Record.size(known) < MAX_BOSSES
    ? reported
    : Record.filter(reported, (_, boss) => Record.has(known, boss))),
});

const NO_RECORDS: BossProgress = {
  killCounts: {},
  personalBests: {},
  highestKillCounts: null,
};

export interface Resync {
  /** The player asked to replace what we have with what the plugin says. */
  readonly isResync: boolean;
  /** Their XP is lower too, so what we had was wrong. */
  readonly isLower: boolean;
}

interface News {
  readonly records: BossProgress;
  readonly activities: ReadonlyArray<Activity>;
}

/**
 * If a player's kill counts come from the Chat Commands plugin. The few that
 * the game itself keeps say nothing of other bosses.
 */
export const hasPluginKillCounts = (killCounts: Numbers) =>
  !Record.isEmptyRecord(
    getBossKillCounts(
      Record.filter(killCounts, (_, boss) => !CLIENT_KILL_COUNT_KEYS.has(boss)),
    ),
  );

/** More at once is someone catching up, not someone who just passed them. */
const MAX_MILESTONES = 5;

/** By their name on the hiscores. */
export const highestKillCountsOf = (bosses: BossProgress | null): Numbers =>
  bosses === null
    ? {}
    : (bosses.highestKillCounts ?? getBossKillCounts(bosses.killCounts));

/**
 * The first count of a boss is only where we start: nobody knows when someone
 * passed the milestones below it. Only a 1 can be a first kill.
 */
const raise = (
  before: Numbers,
  reported: Numbers,
  { canBeFirstKill }: { readonly canBeFirstKill: boolean },
) => {
  const milestones = Object.entries(reported).flatMap(([boss, kills]) => {
    const from = before[boss] ?? (canBeFirstKill && kills === 1 ? 0 : kills);
    const kc = getKcMilestonePassed(boss, from, kills);
    return kc === undefined
      ? []
      : [{ type: "kc_milestone" as const, data: { boss, kc } }];
  });
  return {
    highest: Record.union(before, reported, Math.max),
    milestones: milestones.length > MAX_MILESTONES ? [] : milestones,
  };
};

/** What a plugin counted, by the names of the hiscores. */
export const KillReport = Schema.Struct({
  at: Schema.String,
  killCounts: Schema.Record(Schema.String, Schema.Finite),
});
export interface KillReport extends Schema.Schema.Type<typeof KillReport> {}

/** One for each day, with the time of the last one. */
export const withKillReport = (
  reports: ReadonlyArray<KillReport>,
  { at, killCounts }: KillReport,
): ReadonlyArray<KillReport> => {
  const isSameDay = (report: KillReport) =>
    report.at.slice(0, 10) === at.slice(0, 10);
  const today = reports.find(isSameDay)?.killCounts ?? {};
  return [
    ...reports.filter((report) => !isSameDay(report)),
    { at, killCounts: { ...today, ...killCounts } },
  ];
};

/** What a plugin says that it didn't say before. */
export const newKillsIn = (
  saved: BossProgress | null,
  reported: Numbers,
): Numbers => {
  const known = getBossKillCounts(saved?.killCounts ?? {});
  return Record.filter(
    getBossKillCounts(reported),
    (kills, boss) => kills > (known[boss] ?? 0),
  );
};

/**
 * The milestones between what a player had and what they have. No first kills:
 * a 1 can be years old, and nobody can tell afterwards.
 */
export const milestonesBetween = (before: Numbers, now: Numbers) =>
  raise(before, now, { canBeFirstKill: false }).milestones;

/**
 * What a player's plugin adds to their records, or null when that is nothing.
 * A boss that isn't reported stays: the plugin that counts can be off.
 */
export const withReported = (
  saved: BossProgress | null,
  reported: { readonly killCounts: Numbers; readonly personalBests: Numbers },
  { isResync, isLower }: Resync,
): News | null => {
  const { killCounts, personalBests } = reported;
  const isEmpty =
    Record.isEmptyReadonlyRecord(killCounts) &&
    Record.isEmptyReadonlyRecord(personalBests);
  const isKnown =
    saved !== null &&
    Record.isSubrecord(killCounts, saved.killCounts) &&
    Record.isSubrecord(personalBests, saved.personalBests);
  if (isEmpty || (isKnown && !isResync)) return null;

  const before = saved ?? NO_RECORDS;
  const known = getBossKillCounts(before.killCounts);
  const counts = getBossKillCounts(killCounts);
  // Someone plays on another computer, where a 1 can be years old.
  const isBehind = Object.entries(counts).some(
    ([boss, kills]) => kills < (known[boss] ?? 0),
  );
  const { highest, milestones } = raise(highestKillCountsOf(before), counts, {
    canBeFirstKill: hasPluginKillCounts(before.killCounts) && !isBehind,
  });
  return {
    records: {
      killCounts: add(before.killCounts, killCounts),
      personalBests: add(before.personalBests, personalBests),
      // Otherwise the plugin is only behind, as after playing on a phone.
      highestKillCounts:
        isResync && isLower
          ? { ...highestKillCountsOf(before), ...counts }
          : highest,
    },
    activities: isResync ? [] : milestones,
  };
};

/** The same for the hiscores, that players without that plugin are looked up on. */
export const withHiscores = (
  saved: BossProgress | null,
  /** By their name on the hiscores. */
  counts: Numbers,
): News | null => {
  const before = highestKillCountsOf(saved);
  // They hide low counts, so a boss that shows up is no first kill.
  const { highest, milestones } = raise(before, counts, {
    canBeFirstKill: false,
  });
  return Record.isSubrecord(highest, before)
    ? null
    : {
        records: { ...(saved ?? NO_RECORDS), highestKillCounts: highest },
        activities: milestones,
      };
};
