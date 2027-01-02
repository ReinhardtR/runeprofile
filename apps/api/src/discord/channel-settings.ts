import {
  Effect,
  Equal,
  Option,
  Predicate,
  Record,
  Schema,
  SchemaGetter,
} from "effect";

import type { Activity, ActivityType } from "@runeprofile/domain/activity";
import {
  CA_TASK_DEFAULT_TIER_THRESHOLD,
  type ChannelActivityFilters,
  DEFAULT_CHANNEL_SETTINGS,
  type DiscordChannelSettings,
  type StoredDiscordChannelSettings,
  getActivityThresholdConfig,
} from "@runeprofile/runescape/activity-filters";

const Filters = Schema.Struct({
  mode: Schema.Literals(["blocklist", "allowlist"]),
  // Any text, so what a newer version of us saved can still be read.
  types: Schema.mutable(Schema.Array(Schema.String)),
  thresholds: Schema.Record(Schema.String, Schema.Finite),
});

const Settings = Schema.Struct({
  version: Schema.Literal(2),
  filters: Filters.pipe(
    Schema.withDecodingDefaultTypeKey(
      Effect.succeed(DEFAULT_CHANNEL_SETTINGS.filters),
    ),
  ),
  format: Schema.Literals(["cards", "embeds"]).pipe(
    Schema.withDecodingDefaultTypeKey(
      Effect.succeed(DEFAULT_CHANNEL_SETTINGS.format),
    ),
  ),
});

/**
 * From before there were combat achievement tasks. Without a threshold these
 * channels would hear of every easy one.
 */
const FirstSettings = Schema.Struct({
  version: Schema.Literal(1),
  filters: Filters,
}).pipe(
  Schema.decodeTo(Schema.toType(Settings), {
    decode: SchemaGetter.transform(({ filters }) => ({
      version: 2 as const,
      filters: {
        ...filters,
        thresholds: {
          combat_achievement_task_completed: CA_TASK_DEFAULT_TIER_THRESHOLD,
          ...filters.thresholds,
        },
      },
      format: "cards" as const,
    })),
    encode: SchemaGetter.forbidden(() => "Settings are saved as version 2"),
  }),
);

const decodeSettings = Schema.decodeUnknownOption(
  Schema.Union([Settings, FirstSettings]),
);

/** The defaults for a channel without settings, or with ones we can't read. */
export const parseSettings = Effect.fnUntraced(function* (stored: unknown) {
  if (Predicate.isNullish(stored)) return DEFAULT_CHANNEL_SETTINGS;
  const settings = decodeSettings(stored);
  if (Option.isSome(settings)) return settings.value;
  yield* Effect.logError("A channel has settings we don't know", stored);
  return DEFAULT_CHANNEL_SETTINGS;
});

export const hasDefaultFilters = ({ filters }: DiscordChannelSettings) =>
  Equal.equals(filters, DEFAULT_CHANNEL_SETTINGS.filters);

/**
 * Without what is at its default, so a channel follows the defaults when those
 * change. Null when nothing is left.
 */
export const toStored = (
  settings: DiscordChannelSettings,
): StoredDiscordChannelSettings | null => {
  const { filters, format } = settings;
  const isFiltered = !hasDefaultFilters(settings);
  const isFormatted = format !== DEFAULT_CHANNEL_SETTINGS.format;
  if (!isFiltered && !isFormatted) return null;
  return {
    version: 2,
    ...(isFiltered && { filters }),
    ...(isFormatted && { format }),
  };
};

interface Change {
  readonly settings: DiscordChannelSettings;
  /** What else changed, for the reply. */
  readonly notice?: string;
}

const withFilters = (
  settings: DiscordChannelSettings,
  filters: Partial<ChannelActivityFilters>,
): DiscordChannelSettings => ({
  ...settings,
  filters: { ...settings.filters, ...filters },
});

/** A channel has a list of what it wants or of what it doesn't, never both. */
export const addTypeToList = (
  settings: DiscordChannelSettings,
  type: ActivityType,
  mode: ChannelActivityFilters["mode"],
): Change => {
  const { types, mode: before } = settings.filters;
  if (before === mode) {
    return types.includes(type)
      ? { settings }
      : { settings: withFilters(settings, { types: [...types, type] }) };
  }
  const changed = { settings: withFilters(settings, { mode, types: [type] }) };
  if (types.length === 0) return changed;
  const list = mode === "allowlist" ? "an allow list" : "a block list";
  const kind = before === "allowlist" ? "allow" : "block";
  const filters = types.length === 1 ? "filter" : "filters";
  return {
    ...changed,
    notice: `This channel now uses ${list} — removed ${types.length} ${kind} ${filters}.`,
  };
};

export const setThreshold = (
  settings: DiscordChannelSettings,
  type: ActivityType,
  threshold: number,
) =>
  withFilters(settings, {
    thresholds: { ...settings.filters.thresholds, [type]: threshold },
  });

const removeTypeFromList = (
  settings: DiscordChannelSettings,
  type: ActivityType,
): Change => {
  const types = settings.filters.types.filter((listed) => listed !== type);
  // An empty list of what is allowed would let nothing through.
  return settings.filters.mode === "allowlist" && types.length === 0
    ? {
        settings: withFilters(settings, { mode: "blocklist", types }),
        notice:
          "No allowed activity types left — this channel now receives every type again.",
      }
    : { settings: withFilters(settings, { types }) };
};

type FilterKind = "all" | "list" | "threshold";

/** Null when there is nothing to remove. */
export const removeFilter = (
  settings: DiscordChannelSettings,
  type: ActivityType,
  kind: FilterKind,
): Change | null => {
  const { types, thresholds } = settings.filters;
  const isListed = kind !== "threshold" && types.includes(type);
  const hasThreshold = kind !== "list" && type in thresholds;
  if (!isListed && !hasThreshold) return null;
  const change = isListed ? removeTypeFromList(settings, type) : { settings };
  return hasThreshold
    ? {
        ...change,
        settings: withFilters(change.settings, {
          thresholds: Record.remove(thresholds, type),
        }),
      }
    : change;
};

/**
 * What a channel gets to see. A first pet is a new item too: a channel that
 * would get both only gets the pet.
 */
export const filterActivities = (
  activities: ReadonlyArray<Activity>,
  { mode, types, thresholds }: ChannelActivityFilters,
): ReadonlyArray<Activity> => {
  const wanted = activities.filter((activity) => {
    if (types.includes(activity.type) !== (mode === "allowlist")) return false;
    const threshold = thresholds[activity.type];
    const config = getActivityThresholdConfig(activity.type);
    return (
      threshold === undefined ||
      config === undefined ||
      config.getValue(activity) >= threshold
    );
  });
  const pets = new Set(
    wanted.flatMap(({ type, data }) =>
      type === "pet_obtained" ? [data.itemId] : [],
    ),
  );
  return wanted.filter(
    ({ type, data }) => type !== "new_item_obtained" || !pets.has(data.itemId),
  );
};
