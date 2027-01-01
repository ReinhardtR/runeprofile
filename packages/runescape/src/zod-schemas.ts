// What only the old apps check with zod. It goes when they do.
import { z } from "zod";

import {
  CA_TASK_DEFAULT_TIER_THRESHOLD,
  type ChannelActivityFilters,
  DEFAULT_CHANNEL_SETTINGS,
  type DiscordChannelSettings,
} from "./activity-filters.ts";
import {
  ActivityEventType,
  type ActivityEventTypeValue,
} from "./activity-types.ts";
import {
  CLAN_LINKS,
  type ClanLinkKind,
  MAX_LINK_LENGTH,
  toUrl,
} from "./clan-page.ts";
import { BACKDROPS, NAME_EFFECTS, PANEL_THEMES } from "./cosmetics.ts";

const activityEventTypeValues = Object.values(ActivityEventType) as [
  ActivityEventTypeValue,
  ...ActivityEventTypeValue[],
];

export const ActivityEventTypeSchema = z.enum(activityEventTypeValues);

export const LevelUpEventSchema = z.object({
  type: z.literal(ActivityEventType.LEVEL_UP),
  data: z.object({
    name: z.string(),
    level: z.number(),
  }),
});

export const NewItemObtainedEventSchema = z.object({
  type: z.literal(ActivityEventType.NEW_ITEM_OBTAINED),
  data: z.object({
    itemId: z.number(),
  }),
});

export const AchievementDiaryTierCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.ACHIEVEMENT_DIARY_TIER_COMPLETED),
  data: z.object({
    areaId: z.number(),
    tier: z.number(),
  }),
});

export const CombatAchievementTierCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TIER_COMPLETED),
  data: z.object({
    tierId: z.number(),
  }),
});

export const CombatAchievementTierReachedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TIER_REACHED),
  data: z.object({
    tierId: z.number(),
  }),
});

export const CombatAchievementTaskCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.COMBAT_ACHIEVEMENT_TASK_COMPLETED),
  data: z.object({
    taskIndex: z.number(),
  }),
});

export const QuestCompletedEventSchema = z.object({
  type: z.literal(ActivityEventType.QUEST_COMPLETED),
  data: z.object({
    questId: z.number(),
  }),
});

export const MaxedEventSchema = z.object({
  type: z.literal(ActivityEventType.MAXED),
  data: z.object({}),
});

export const XpMilestoneEventSchema = z.object({
  type: z.literal(ActivityEventType.XP_MILESTONE),
  data: z.object({
    name: z.string(),
    xp: z.number(),
  }),
});

export const ValuableDropEventSchema = z.object({
  type: z.literal(ActivityEventType.VALUABLE_DROP),
  data: z.object({
    itemId: z.number(),
    value: z.number(),
  }),
});

/**
 * A pet drop, first or duplicate. A first pet is also a new collection log
 * item, so it comes with a `new_item_obtained` event for the same item.
 */
export const PetObtainedEventSchema = z.object({
  type: z.literal(ActivityEventType.PET_OBTAINED),
  data: z.object({
    itemId: z.number(),
    /** 1 for a first pet, or how many a duplicate brings the player to. */
    count: z.number().int().min(1),
  }),
});
export const KcMilestoneEventSchema = z.object({
  type: z.literal(ActivityEventType.KC_MILESTONE),
  data: z.object({
    /** The boss or activity's name on the hiscores. */
    boss: z.string(),
    kc: z.number(),
  }),
});

export const ActivityEventSchema = z.discriminatedUnion("type", [
  LevelUpEventSchema,
  NewItemObtainedEventSchema,
  AchievementDiaryTierCompletedEventSchema,
  CombatAchievementTierCompletedEventSchema,
  CombatAchievementTierReachedEventSchema,
  CombatAchievementTaskCompletedEventSchema,
  QuestCompletedEventSchema,
  MaxedEventSchema,
  XpMilestoneEventSchema,
  ValuableDropEventSchema,
  PetObtainedEventSchema,
  KcMilestoneEventSchema,
]);

export const ChannelActivityFiltersSchema = z.object({
  mode: z.enum(["blocklist", "allowlist"]),
  types: z.array(z.string()),
  thresholds: z.record(z.string(), z.number()),
});

export const ActivityFormatSchema = z.enum(["cards", "embeds"]);

const DiscordChannelSettingsV1Schema = z.object({
  version: z.literal(1),
  filters: ChannelActivityFiltersSchema,
});

export const DiscordChannelSettingsSchema = z.object({
  version: z.literal(2),
  filters: ChannelActivityFiltersSchema.default((): ChannelActivityFilters =>
    structuredClone(DEFAULT_CHANNEL_SETTINGS.filters),
  ),
  format: ActivityFormatSchema.default("cards"),
});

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

const link = (kind: ClanLinkKind) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      const { label, example, allowed } = CLAN_LINKS[kind];
      const url = toUrl(value, allowed);
      // Checked last, because special characters get longer in an address.
      if (url && url.length <= MAX_LINK_LENGTH) return url;
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: url
          ? "This link is too long."
          : `Not a ${label} link, like ${example}.`,
      });
      return z.NEVER;
    });

export const ClanLinksSchema = z.object({
  discord: link("discord"),
  website: link("website"),
  youtube: link("youtube"),
  twitch: link("twitch"),
});
export type ClanLinks = z.output<typeof ClanLinksSchema>;

const pick = <T extends string>(options: Record<T, string>) =>
  z.enum(Object.keys(options) as [T, ...T[]]).optional();

/** What the player picks. The badge isn't picked, it follows from support. */
export const CosmeticsSchema = z.object({
  backdrop: pick(BACKDROPS),
  nameEffect: pick(NAME_EFFECTS),
  panelTheme: pick(PANEL_THEMES),
});
export type Cosmetics = z.infer<typeof CosmeticsSchema>;

/** Reads a saved look, leaving out choices that no longer exist. */
export function parseStoredCosmetics(stored: unknown): Cosmetics {
  const values = (stored ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(CosmeticsSchema.shape).flatMap(([key, schema]) => {
      const parsed = schema.safeParse(values[key]);
      return parsed.success && parsed.data ? [[key, parsed.data]] : [];
    }),
  );
}
