import { COLLECTION_LOG_TABS } from "./collection-log.ts";
import type { HiscoreActivity } from "./hiscores.ts";

type KcMilestoneLadder = {
  steps: readonly number[];
  /** Past the last step, every multiple of this is a milestone. */
  every: number;
};

/**
 * Which kill counts are worth an activity, by how long a kill takes and how
 * often people do it. A 1 marks content where the first kill is a feat.
 */
const KC_MILESTONE_LADDERS = {
  feat: { steps: [1, 5, 10, 25, 50, 100], every: 100 },
  slow: { steps: [10, 50, 100, 250, 500, 1_000], every: 1_000 },
  long: { steps: [1, 50, 100, 250, 500, 1_000], every: 1_000 },
  normal: { steps: [100, 500, 1_000, 2_500, 5_000, 10_000], every: 5_000 },
  fast: { steps: [500, 1_000, 2_500, 5_000, 10_000], every: 5_000 },
} satisfies Record<string, KcMilestoneLadder>;

type KcMilestoneGroup = keyof typeof KC_MILESTONE_LADDERS;

/** By hiscore name. Anything not listed, new bosses included, is "normal". */
const KC_MILESTONE_GROUPS: Record<string, KcMilestoneGroup> = {
  "Sol Heredit": "feat",
  "TzKal-Zuk": "feat",

  Bryophyta: "slow",
  Hespori: "slow",
  Mimic: "slow",
  Obor: "slow",
  Skotizo: "slow",
  "TzTok-Jad": "slow",

  "Chambers of Xeric": "long",
  "Chambers of Xeric: Challenge Mode": "long",
  "Doom of Mokhaiotl": "long",
  "Lunar Chests": "long",
  Nightmare: "long",
  "Phosani's Nightmare": "long",
  "The Corrupted Gauntlet": "long",
  "The Fractured Archive": "long",
  "The Gauntlet": "long",
  "Theatre of Blood": "long",
  "Theatre of Blood: Hard Mode": "long",
  "Tombs of Amascut": "long",
  "Tombs of Amascut: Expert Mode": "long",

  "Alchemical Hydra": "fast",
  Araxxor: "fast",
  Cerberus: "fast",
  Kraken: "fast",
  "Thermonuclear Smoke Devil": "fast",
  Vorkath: "fast",
  Zulrah: "fast",
};

/**
 * Chat Commands keys of everything with KC milestones, by hiscore name (the
 * name used in activities). Taken from the collection log's kill count lines,
 * so a boss added there gets milestones too. Clue scrolls are no kills.
 */
export const KC_MILESTONE_BOSSES: ReadonlyMap<string, readonly string[]> =
  new Map([
    ...COLLECTION_LOG_TABS.flatMap((tab) => tab.pages)
      .flatMap((page) => page.counters ?? [])
      .flatMap((counter): Array<[string, string[]]> =>
        counter.type === "kc" &&
        counter.hiscore &&
        !counter.hiscore.startsWith("Clue Scrolls") &&
        counter.keys
          ? [[counter.hiscore, counter.keys]]
          : [],
      ),
    // Its collection log page has no kill count line.
    ["Mimic", ["mimic"]] as [string, string[]],
  ]);

/** Where the hiscore name is not what players call it. */
const DISPLAY_NAMES: Record<string, string> = {
  "Barrows Chests": "Barrows",
  "Lunar Chests": "Moons of Peril",
  "Rifts closed": "Guardians of the Rift",
};

export function getKcBossName(boss: string): string {
  return DISPLAY_NAMES[boss] ?? boss;
}

/** Kill counts by hiscore name. */
export type BossKillCounts = Record<string, number>;

/**
 * Chat Commands kill counts by hiscore name. Some bosses were stored under
 * more than one key over the years; the highest is the current one.
 */
export function getBossKillCounts(
  chatCommandsKillCounts: Record<string, number>,
): BossKillCounts {
  const result: BossKillCounts = {};
  for (const [boss, keys] of KC_MILESTONE_BOSSES) {
    const kc = Math.max(...keys.map((key) => chatCommandsKillCounts[key] ?? 0));
    if (kc > 0) result[boss] = kc;
  }
  return result;
}

/** Hiscore kill counts by hiscore name. Unranked bosses (-1) are left out. */
export function getHiscoreBossKillCounts(hiscores: {
  readonly activities: ReadonlyArray<Pick<HiscoreActivity, "name" | "score">>;
}): BossKillCounts {
  const result: BossKillCounts = {};
  for (const { name, score } of hiscores.activities) {
    if (score > 0 && KC_MILESTONE_BOSSES.has(name)) result[name] = score;
  }
  return result;
}

/**
 * Counts can catch up long after the kills (played on mobile, or on another
 * computer). Further past a milestone than this share of it is old news.
 */
const MAX_OVERSHOOT = 0.1;

/** The highest milestone just passed going from `oldKc` to `newKc`, if any. */
export function getKcMilestonePassed(
  boss: string,
  oldKc: number,
  newKc: number,
): number | undefined {
  const { steps, every }: KcMilestoneLadder =
    KC_MILESTONE_LADDERS[KC_MILESTONE_GROUPS[boss] ?? "normal"];
  const repeated = Math.floor(newKc / every) * every;
  const milestone =
    repeated > steps[steps.length - 1]!
      ? repeated
      : steps.findLast((step) => newKc >= step);
  if (milestone === undefined || milestone <= oldKc) return undefined;
  const isRecent = newKc - milestone <= Math.ceil(milestone * MAX_OVERSHOOT);
  return isRecent ? milestone : undefined;
}
