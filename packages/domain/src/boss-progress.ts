import { Schema } from "effect";

import { CLIENT_KILL_COUNT_KEYS } from "@runeprofile/runescape/client-variables";
import {
  getBossKillCounts,
  getKcMilestonePassed,
} from "@runeprofile/runescape/kc-milestones";

import type { Activity } from "./activity.ts";
import { type Numbers, isPartOf } from "./progress.ts";

const Records = Schema.Record(Schema.String, Schema.Finite);

export const BossProgress = Schema.Struct({
  /** As the plugin names the bosses. */
  killCounts: Records,
  /** In seconds. */
  personalBests: Records,
  /** By their name on the hiscores. Null when nothing looked at them yet. */
  highestKillCounts: Schema.NullOr(Records),
});
export type BossProgress = typeof BossProgress.Type;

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
  Object.keys(
    getBossKillCounts(
      Object.fromEntries(
        Object.entries(killCounts).filter(
          ([boss]) => !CLIENT_KILL_COUNT_KEYS.has(boss),
        ),
      ),
    ),
  ).length > 0;

/** More at once is someone catching up, not someone who just passed them. */
const MAX_MILESTONES = 5;

const highestBefore = ({ highestKillCounts, killCounts }: BossProgress) =>
  highestKillCounts ?? getBossKillCounts(killCounts);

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
    highest: {
      ...before,
      ...Object.fromEntries(
        Object.entries(reported).map(([boss, kills]) => [
          boss,
          Math.max(before[boss] ?? 0, kills),
        ]),
      ),
    },
    milestones: milestones.length > MAX_MILESTONES ? [] : milestones,
  };
};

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
    Object.keys(killCounts).length + Object.keys(personalBests).length === 0;
  const isKnown =
    saved !== null &&
    isPartOf(killCounts, saved.killCounts) &&
    isPartOf(personalBests, saved.personalBests);
  if (isEmpty || (isKnown && !isResync)) return null;

  const before = saved ?? NO_RECORDS;
  const known = getBossKillCounts(before.killCounts);
  const counts = getBossKillCounts(killCounts);
  // Someone plays on another computer, where a 1 can be years old.
  const isBehind = Object.entries(counts).some(
    ([boss, kills]) => kills < (known[boss] ?? 0),
  );
  const { highest, milestones } = raise(highestBefore(before), counts, {
    canBeFirstKill: hasPluginKillCounts(before.killCounts) && !isBehind,
  });
  return {
    records: {
      killCounts: { ...before.killCounts, ...killCounts },
      personalBests: { ...before.personalBests, ...personalBests },
      highestKillCounts: isResync
        ? { ...highestBefore(before), ...counts }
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
  const before = highestBefore(saved ?? NO_RECORDS);
  // They hide low counts, so a boss that shows up is no first kill.
  const { highest, milestones } = raise(before, counts, {
    canBeFirstKill: false,
  });
  return isPartOf(highest, before)
    ? null
    : {
        records: { ...(saved ?? NO_RECORDS), highestKillCounts: highest },
        activities: milestones,
      };
};
