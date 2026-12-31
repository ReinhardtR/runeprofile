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
export const highestOf = (bosses: BossProgress | null): Numbers =>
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

/** The milestones between what a player had and what they have. */
export const milestonesBetween = (before: Numbers, now: Numbers) =>
  raise(before, now, { canBeFirstKill: !Record.isEmptyRecord(before) })
    .milestones;

/**
 * What a player's plugin adds to their records, or null when that is nothing.
 * A boss that isn't reported stays: the plugin that counts can be off.
 */
export const withReported = (
  saved: BossProgress | null,
  reported: { readonly killCounts: Numbers; readonly personalBests: Numbers },
  { isResync }: { readonly isResync: boolean },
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
  const { highest, milestones } = raise(highestOf(before), counts, {
    canBeFirstKill: hasPluginKillCounts(before.killCounts) && !isBehind,
  });
  return {
    records: {
      killCounts: add(before.killCounts, killCounts),
      personalBests: add(before.personalBests, personalBests),
      highestKillCounts: isResync
        ? { ...highestOf(before), ...counts }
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
  const before = highestOf(saved);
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
