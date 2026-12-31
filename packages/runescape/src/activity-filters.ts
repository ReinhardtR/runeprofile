import { z } from "zod";

import { getAchievementDiaryTierName } from "./achievement-diaries.ts";
import type { ActivityEvent } from "./activities.ts";
import {
  ActivityEventType,
  type ActivityEventTypeValue,
  ValuableDropThreshold,
} from "./activity-types.ts";
import {
  getCombatAchievementTaskByIndex,
  getCombatAchievementTierName,
} from "./combat-achievements.ts";
import {
  QuestDifficulty,
  getQuestById,
  getQuestDifficultyName,
} from "./quests.ts";

/**
 * Configuration describing the numeric "threshold" an activity type supports.
 *
 * A threshold is always a *minimum* — an activity passes the filter when its
 * extracted value is `>=` the configured threshold.
 */
export type ActivityThresholdConfig = {
  /** Short unit label, e.g. "level", "XP", "gp", "quest points", "tier". */
  unit: string;
  /** Inclusive lower bound for a valid threshold value. */
  min: number;
  /** Inclusive upper bound for a valid threshold value. */
  max: number;
  /** Suggested threshold values surfaced in Discord autocomplete. */
  suggestions: readonly number[];
  /** Extracts the comparable numeric value from a matching activity event. */
  getValue: (activity: ActivityEvent) => number;
  /**
   * Renders a threshold value as a complete, human-readable phrase used in
   * feedback text, autocomplete labels and the guide — e.g. `50` -> "level 50",
   * `50_000_000` -> "50M gp", tier `2` -> "Hard".
   */
  format: (value: number) => string;
};

export type ActivityFilterMeta = {
  /** Human-readable label for the activity type. */
  label: string;
  /** Threshold configuration, or `undefined` if the type isn't threshold-able. */
  threshold?: ActivityThresholdConfig;
  /**
   * Legacy types are no longer generated — they exist only to render old
   * activity log rows, and are hidden from the filter commands and guide.
   */
  legacy?: boolean;
};

/** Formats a large number into an abbreviated string, e.g. `50_000_000` -> "50M". */
export function abbreviate(value: number): string {
  if (value >= 1_000_000_000)
    return `${Number((value / 1_000_000_000).toFixed(1))}B`;
  if (value >= 1_000_000) return `${Number((value / 1_000_000).toFixed(1))}M`;
  if (value >= 1_000) return `${Number((value / 1_000).toFixed(1))}K`;
  return String(value);
}

/**
 * Parses user-typed threshold input into a number — the inverse of
 * `abbreviate`. Accepts plain integers ("5000000"), digit separators
 * ("5,000,000", "5 000 000"), and k/m/b shorthand ("750k", "5m", "1.5b").
 * Returns `undefined` for anything else (including fractions without a
 * suffix, where rounding would silently change the user's value).
 */
export function parseThresholdInput(input: string): number | undefined {
  const cleaned = input
    .trim()
    .toLowerCase()
    .replace(/[,_\s]/g, "");
  const match = /^(\d+(?:\.\d+)?)([kmb])?$/.exec(cleaned);
  if (!match) return undefined;

  const digits = match[1] ?? "";
  const suffix = match[2];
  if (!suffix && digits.includes(".")) return undefined;

  const multiplier =
    suffix === "k"
      ? 1_000
      : suffix === "m"
        ? 1_000_000
        : suffix === "b"
          ? 1_000_000_000
          : 1;
  const value = Math.round(Number(digits) * multiplier);
  return Number.isSafeInteger(value) ? value : undefined;
}

/**
 * Single source of truth for activity-type labels and threshold behaviour.
 *
 * To make a new activity type threshold-able, add a `threshold` config here —
 * the Discord command options, autocomplete, feedback text, the filtering
 * engine, and the web guide all derive from this registry.
 */
export const ACTIVITY_FILTER_META: Record<
  ActivityEventTypeValue,
  ActivityFilterMeta
> = {
  [ActivityEventType.LEVEL_UP]: {
    label: "Level Up",
    threshold: {
      unit: "level",
      min: 1,
      max: 99,
      suggestions: [50, 60, 70, 80, 90, 95, 99],
      getValue: (a) =>
        a.type === ActivityEventType.LEVEL_UP ? a.data.level : 0,
      format: (v) => `level ${v}`,
    },
  },
  [ActivityEventType.XP_MILESTONE]: {
    label: "XP Milestone",
    threshold: {
      unit: "XP",
      min: 1,
      max: 200_000_000,
      suggestions: [
        25_000_000, 50_000_000, 100_000_000, 150_000_000, 200_000_000,
      ],
      getValue: (a) =>
        a.type === ActivityEventType.XP_MILESTONE ? a.data.xp : 0,
      format: (v) => `${abbreviate(v)} XP`,
    },
  },
  [ActivityEventType.VALUABLE_DROP]: {
    label: "Valuable Drop",
    threshold: {
      unit: "gp",
      // RuneProfile only records drops at or above this floor, so a lower
      // threshold would be a no-op.
      min: ValuableDropThreshold,
      max: 2_147_483_647,
      suggestions: [5_000_000, 10_000_000, 25_000_000, 50_000_000, 100_000_000],
      getValue: (a) =>
        a.type === ActivityEventType.VALUABLE_DROP ? a.data.value : 0,
      format: (v) => `${abbreviate(v)} gp`,
    },
  },
  [ActivityEventType.QUEST_COMPLETED]: {
    label: "Quest Completed",
    threshold: {
      unit: "difficulty",
      min: QuestDifficulty.INTERMEDIATE,
      // SPECIAL (Recipe for Disaster) sits above GRANDMASTER, so it passes
      // any settable threshold.
      max: QuestDifficulty.GRANDMASTER,
      suggestions: [
        QuestDifficulty.INTERMEDIATE,
        QuestDifficulty.EXPERIENCED,
        QuestDifficulty.MASTER,
        QuestDifficulty.GRANDMASTER,
      ],
      getValue: (a) =>
        a.type === ActivityEventType.QUEST_COMPLETED
          ? (getQuestById(a.data.questId)?.difficulty ?? 0)
          : 0,
      format: (v) =>
        getQuestDifficultyName(v as QuestDifficulty) ?? `difficulty ${v}`,
    },
  },
  [ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED]: {
    label: "Combat Achievement Tier Reached",
    threshold: {
      unit: "tier",
      min: 1,
      max: 6,
      suggestions: [1, 2, 3, 4, 5, 6],
      getValue: (a) =>
        a.type === ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED
          ? a.data.tierId
          : 0,
      format: (v) => getCombatAchievementTierName(v) ?? `tier ${v}`,
    },
  },
  [ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED]: {
    label: "Combat Achievement Task",
    threshold: {
      unit: "tier",
      min: 1,
      max: 6,
      suggestions: [1, 2, 3, 4, 5, 6],
      getValue: (a) =>
        a.type === ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED
          ? (getCombatAchievementTaskByIndex(a.data.taskIndex)?.tierId ?? 0)
          : 0,
      format: (v) => getCombatAchievementTierName(v) ?? `tier ${v}`,
    },
  },
  [ActivityEventType.COMBAT_ACHIEVEMENT_TIER_COMPLETED]: {
    label: "Combat Achievement",
    legacy: true,
  },
  [ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED]: {
    label: "Achievement Diary",
    threshold: {
      unit: "tier",
      min: 0,
      max: 3,
      suggestions: [0, 1, 2, 3],
      getValue: (a) =>
        a.type === ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED
          ? a.data.tier
          : 0,
      format: (v) => getAchievementDiaryTierName(v) ?? `tier ${v}`,
    },
  },
  [ActivityEventType.NEW_ITEM_OBTAINED]: {
    label: "New Item Obtained",
  },
  [ActivityEventType.PET_OBTAINED]: {
    label: "Pet",
  },
  [ActivityEventType.KC_MILESTONE]: {
    label: "KC Milestone",
  },
  [ActivityEventType.MAXED]: {
    label: "Maxed",
  },
};

/** Returns the human-readable label for an activity type. */
export function getActivityTypeLabel(type: ActivityEventTypeValue): string {
  return ACTIVITY_FILTER_META[type]?.label ?? type;
}

/** Returns the threshold config for an activity type, or `undefined`. */
export function getActivityThresholdConfig(
  type: ActivityEventTypeValue,
): ActivityThresholdConfig | undefined {
  return ACTIVITY_FILTER_META[type]?.threshold;
}

/** Activity types users can filter on (excludes legacy types), in registry order. */
export const FILTERABLE_ACTIVITY_TYPES = (
  Object.keys(ACTIVITY_FILTER_META) as ActivityEventTypeValue[]
).filter((type) => !ACTIVITY_FILTER_META[type].legacy);

/** Activity types that support a threshold, in registry order. */
export const THRESHOLD_ACTIVITY_TYPES = FILTERABLE_ACTIVITY_TYPES.filter(
  (type) => ACTIVITY_FILTER_META[type].threshold !== undefined,
);

/**
 * A channel's activity filter configuration.
 *
 * - `mode: "blocklist"` — every activity type is sent except those in `types`.
 * - `mode: "allowlist"` — only the activity types in `types` are sent.
 * - `thresholds` — per-type minimums; an activity is dropped when its value is
 *   below the configured minimum (independent of the mode/types check).
 *
 * `types` and `thresholds` keys are activity type values, kept as plain
 * strings so settings written by a newer deploy (with new activity types)
 * still parse on older code.
 */
export const ChannelActivityFiltersSchema = z.object({
  mode: z.enum(["blocklist", "allowlist"]),
  types: z.array(z.string()),
  thresholds: z.record(z.string(), z.number()),
});
export type ChannelActivityFilters = z.infer<
  typeof ChannelActivityFiltersSchema
>;

/** How a channel gets its activities: drawn as images, or as plain embeds. */
export const ActivityFormatSchema = z.enum(["cards", "embeds"]);
export type ActivityFormat = z.infer<typeof ActivityFormatSchema>;

const DiscordChannelSettingsV1Schema = z.object({
  version: z.literal(1),
  filters: ChannelActivityFiltersSchema,
});

/**
 * Per-channel Discord bot settings, stored as a single JSONB document. What
 * a channel left at the default is not stored, so it follows the defaults
 * when those change.
 *
 * Bump `version` (and migrate in `parseDiscordChannelSettings`) when the
 * shape — or the meaning of an absent key — changes.
 */
export const DiscordChannelSettingsSchema = z.object({
  version: z.literal(2),
  filters: ChannelActivityFiltersSchema.default((): ChannelActivityFilters =>
    structuredClone(DEFAULT_CHANNEL_SETTINGS.filters),
  ),
  format: ActivityFormatSchema.default("cards"),
});
export type DiscordChannelSettings = z.infer<
  typeof DiscordChannelSettingsSchema
>;
/** The document as stored, with the defaults left out. */
export type StoredDiscordChannelSettings = z.input<
  typeof DiscordChannelSettingsSchema
>;

/**
 * Default tier threshold for individual combat achievement task activities —
 * Master (5). Tasks are spammy at lower tiers, so channels only see Master+
 * tasks unless they change or remove the threshold.
 */
export const CA_TASK_DEFAULT_TIER_THRESHOLD = 5;

/**
 * Parses a stored channel settings document, migrating older versions
 * forward. Returns `undefined` for unrecognizable documents.
 *
 * v1 -> v2: v1 documents predate the `combat_achievement_task_completed`
 * activity type, so they get the default Master+ task threshold — otherwise
 * every pre-existing customized channel would receive low-tier task spam.
 * The migrated document is only persisted on the channel's next settings
 * save; from then on an explicit threshold removal sticks.
 */
export function parseDiscordChannelSettings(
  doc: unknown,
): DiscordChannelSettings | undefined {
  const v2 = DiscordChannelSettingsSchema.safeParse(doc);
  if (v2.success) return v2.data;

  const v1 = DiscordChannelSettingsV1Schema.safeParse(doc);
  if (v1.success) {
    return {
      version: 2,
      filters: {
        ...v1.data.filters,
        thresholds: {
          [ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED]:
            CA_TASK_DEFAULT_TIER_THRESHOLD,
          ...v1.data.filters.thresholds,
        },
      },
      format: "cards",
    };
  }

  return undefined;
}

/**
 * The default ("Light") settings. Channels without a settings row use these —
 * `/watch filter reset` returns a channel to them.
 */
export const DEFAULT_CHANNEL_SETTINGS: DiscordChannelSettings = {
  version: 2,
  filters: {
    mode: "blocklist",
    types: [],
    thresholds: {
      [ActivityEventType.LEVEL_UP]: 50,
      [ActivityEventType.QUEST_COMPLETED]: QuestDifficulty.EXPERIENCED,
      [ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED]:
        CA_TASK_DEFAULT_TIER_THRESHOLD,
    },
  },
  format: "cards",
};

/** Filters that pass every activity through — used by `/watch filter clear`. */
export const PASS_EVERYTHING_FILTERS: ChannelActivityFilters = {
  mode: "blocklist",
  types: [],
  thresholds: {},
};
