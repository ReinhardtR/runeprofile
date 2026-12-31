import { Effect, Option, Record, Schema, flow } from "effect";
import { SqlClient } from "effect/sql";

import { ActivityType } from "@runeprofile/domain/activity";
import {
  type ChannelActivityFilters,
  DEFAULT_CHANNEL_SETTINGS,
  type DiscordChannelSettings,
  PASS_EVERYTHING_FILTERS,
  getActivityThresholdConfig,
  getActivityTypeLabel,
} from "@runeprofile/runescape/activity-filters";

import { orUndefined } from "../platform/or-undefined.ts";
import {
  addTypeToList,
  hasDefaultFilters,
  parseSettings,
  removeFilter,
  setThreshold,
  toStored,
} from "./channel-settings.ts";
import * as DiscordSql from "./discord-sql.ts";
import { parseThreshold, suggestThresholds } from "./thresholds.ts";

/** Which command it is, as in `/watch player add`. */
export interface WatchCommand {
  /** Empty for a command outside a group. */
  readonly group: string;
  readonly name: string;
  readonly channel: string;
  readonly options: { readonly [name: string]: unknown };
}

export interface Suggestion {
  readonly name: string;
  readonly value: string;
}

class UnknownPlayer extends Schema.TaggedError<UnknownPlayer>()(
  "UnknownPlayer",
  {},
) {}

type Reply = Effect.Effect<string, UnknownPlayer>;

/** What Discord sends is one of our own choices, or it isn't from Discord. */
const optionsOf = <S extends Schema.ConstraintDecoder<unknown>>(schema: S) =>
  flow(Schema.decodeUnknownEffect(schema), Effect.orDie);

const rsnOf = optionsOf(Schema.Struct({ rsn: Schema.String }));
const clanOf = optionsOf(Schema.Struct({ clan: Schema.String }));
const activityOf = optionsOf(Schema.Struct({ activity: ActivityType }));
const thresholdOf = optionsOf(
  Schema.Struct({ activity: ActivityType, value: Schema.String }),
);
const filterOf = optionsOf(
  Schema.Struct({
    activity: ActivityType,
    filter: Schema.optionalKey(Schema.Literals(["all", "list", "threshold"])),
  }),
);
const formatOf = optionsOf(
  Schema.Struct({ format: Schema.Literals(["cards", "embeds"]) }),
);

const isActivityType = Schema.is(ActivityType);

/** Settings can have a type from a newer version of us. */
const labelOf = (type: string) =>
  isActivityType(type) ? getActivityTypeLabel(type) : type;

const describeThreshold = ([type, threshold]: readonly [string, number]) => {
  const config = isActivityType(type)
    ? getActivityThresholdConfig(type)
    : undefined;
  const minimum = config ? config.format(threshold) : String(threshold);
  return `- ${labelOf(type)} — minimum ${minimum}`;
};

const describeFilters = ({
  mode,
  types,
  thresholds,
}: ChannelActivityFilters) => {
  const minimums = Object.entries(thresholds);
  if (types.length === 0 && minimums.length === 0) {
    return "No activity filters set for this channel. All activity types will be sent.";
  }
  const isAllowlist = mode === "allowlist";
  const lines = ["**Activity Filters**", ""];
  if (types.length > 0) {
    lines.push(
      isAllowlist ? "✅ **Allowed:**" : "🚫 **Blocked:**",
      ...types.map((type) => `- ${labelOf(type)}`),
    );
  }
  if (minimums.length > 0) {
    lines.push("📊 **Thresholds:**", ...minimums.map(describeThreshold));
  }
  const sent = isAllowlist
    ? "Only allowed activity types will be sent"
    : "All activity types except blocked ones will be sent";
  const end = minimums.length > 0 ? ", subject to thresholds" : "";
  return [...lines, "", `*${sent}${end}.*`].join("\n");
};

const withNotice = (reply: string, notice: string | undefined) =>
  notice === undefined ? reply : `${reply}\n\n${notice}`;

const REMOVED = {
  all: "all filters",
  list: "the allow/block filter",
  threshold: "the threshold",
};

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const queries = yield* DiscordSql.make;

  const accountIdOf = Effect.fnUntraced(function* (username: string) {
    const account = yield* queries.findAccountId(username);
    if (Option.isNone(account)) return yield* new UnknownPlayer();
    return account.value.id;
  });

  const addWatch = Effect.fnUntraced(function* (
    watch: Omit<Parameters<typeof queries.addWatch>[0], "id">,
  ) {
    const id = yield* Effect.sync(() => crypto.randomUUID());
    return Option.isSome(yield* queries.addWatch({ id, ...watch }));
  });

  const readSettings = Effect.fnUntraced(function* (channel: string) {
    const row = Option.getOrUndefined(yield* queries.findSettings(channel));
    return yield* parseSettings(row?.settings);
  });

  const saveSettings = (channel: string, settings: DiscordChannelSettings) => {
    const stored = toStored(settings);
    return stored
      ? queries.saveSettings({ channel, settings: stored })
      : queries.removeSettings(channel);
  };

  /** One after the other, or two commands at once undo each other. */
  const changeSettings = Effect.fnUntraced(
    function* (
      channel: string,
      decide: (before: DiscordChannelSettings) => {
        /** Without them, everything stays. */
        readonly settings?: DiscordChannelSettings;
        readonly reply: string;
      },
    ) {
      yield* queries.lockSettings(channel);
      const { settings, reply } = decide(yield* readSettings(channel));
      if (settings) yield* saveSettings(channel, settings);
      return reply;
    },
    sql.withTransaction,
    Effect.orDie,
  );

  const addToList = (mode: ChannelActivityFilters["mode"], reply: string) =>
    Effect.fnUntraced(function* ({ channel, options }: WatchCommand) {
      const { activity } = yield* activityOf(options);
      return yield* changeSettings(channel, (before) => {
        const { settings, notice } = addTypeToList(before, activity, mode);
        return {
          settings,
          reply: withNotice(`${reply}: ${labelOf(activity)}`, notice),
        };
      });
    });

  const commands: {
    readonly [group: string]: {
      readonly [name: string]: (command: WatchCommand) => Reply;
    };
  } = {
    player: {
      add: Effect.fnUntraced(function* ({ channel, options }) {
        const { rsn } = yield* rsnOf(options);
        const target = yield* accountIdOf(rsn);
        return (yield* addWatch({ channel, type: "player", target }))
          ? `Added player watch for: ${rsn}`
          : `Already watching player: ${rsn}`;
      }),
      remove: Effect.fnUntraced(function* ({ channel, options }) {
        const { rsn } = yield* rsnOf(options);
        const target = yield* accountIdOf(rsn);
        yield* queries.removeWatch({ channel, type: "player", target });
        return `Removed player watch for: ${rsn}`;
      }),
      list: Effect.fnUntraced(function* ({ channel }) {
        const players = yield* queries.findWatchedPlayers(channel);
        return players.length > 0
          ? `You're watching the following players:\n${players.join(", ")}`
          : "Your player watch list is empty.";
      }),
    },
    clan: {
      add: Effect.fnUntraced(function* ({ channel, options }) {
        const { clan } = yield* clanOf(options);
        const target = clan.toLowerCase();
        return (yield* addWatch({ channel, type: "clan", target }))
          ? `Added clan watch for: ${clan}`
          : `Already watching clan: ${clan}`;
      }),
      remove: Effect.fnUntraced(function* ({ channel, options }) {
        const { clan } = yield* clanOf(options);
        const target = clan.toLowerCase();
        yield* queries.removeWatch({ channel, type: "clan", target });
        return `Removed clan watch for: ${clan}`;
      }),
      list: Effect.fnUntraced(function* ({ channel }) {
        const clans = yield* queries.findWatchedClans(channel);
        return clans.length > 0
          ? `You're watching the following clans:\n${clans.join(", ")}`
          : "Your clan watch list is empty.";
      }),
    },
    filter: {
      allow: addToList("allowlist", "Added allow filter for"),
      block: addToList("blocklist", "Added block filter for"),
      threshold: Effect.fnUntraced(function* ({ channel, options }) {
        const { activity, value } = yield* thresholdOf(options);
        const label = labelOf(activity);
        const config = getActivityThresholdConfig(activity);
        if (!config) return `${label} doesn't support a threshold.`;
        const { min, max, format } = config;
        const threshold = parseThreshold(config, value);
        if (threshold === undefined) {
          return `Couldn't read "${value}" as a value — use a number like 5000000, shorthand like 750k / 5m, or pick a suggestion.`;
        }
        if (threshold < min || threshold > max) {
          return `Threshold for ${label} must be between ${format(min)} and ${format(max)}.`;
        }
        return yield* changeSettings(channel, (before) => ({
          settings: setThreshold(before, activity, threshold),
          reply: `Set ${label} threshold to **${format(threshold)}** — only activities at or above this will be sent.`,
        }));
      }),
      remove: Effect.fnUntraced(function* ({ channel, options }) {
        const { activity, filter = "all" } = yield* filterOf(options);
        const label = labelOf(activity);
        return yield* changeSettings(channel, (before) => {
          const change = removeFilter(before, activity, filter);
          return change
            ? {
                settings: change.settings,
                reply: withNotice(
                  `Removed ${REMOVED[filter]} for: ${label}`,
                  change.notice,
                ),
              }
            : { reply: `No matching filter found for: ${label}` };
        });
      }),
      list: Effect.fnUntraced(function* ({ channel }) {
        const settings = yield* readSettings(channel);
        const filters = describeFilters(settings.filters);
        return hasDefaultFilters(settings)
          ? `This channel uses the default filters.\n\n${filters}`
          : filters;
      }),
      reset: Effect.fnUntraced(function* ({ channel }) {
        const { filters } = DEFAULT_CHANNEL_SETTINGS;
        return yield* changeSettings(channel, (before) => ({
          settings: { ...before, filters },
          reply: `Reset to the default filters.\n\n${describeFilters(filters)}`,
        }));
      }),
      clear: Effect.fnUntraced(function* ({ channel }) {
        return yield* changeSettings(channel, (before) => ({
          settings: { ...before, filters: PASS_EVERYTHING_FILTERS },
          reply:
            "Cleared all activity filters. All activity types will be sent.",
        }));
      }),
    },
    "": {
      format: Effect.fnUntraced(function* ({ channel, options }) {
        const { format } = yield* formatOf(options);
        const looks = format === "cards" ? "image cards" : "embeds";
        return yield* changeSettings(channel, (before) => ({
          settings: { ...before, format },
          reply: `Activities in this channel are now sent as ${looks}.`,
        }));
      }),
    },
  };

  /** Always has a reply, or Discord shows that we didn't answer. */
  const replyTo = Effect.fn("Watch.replyTo")(
    function* (command: WatchCommand) {
      const group = Record.get(commands, command.group);
      if (Option.isNone(group)) return "Unknown sub group";
      const handler = Record.get(group.value, command.name);
      if (Option.isNone(handler)) {
        return ["Unknown", command.group, "subcommand"]
          .filter(Boolean)
          .join(" ");
      }
      return yield* handler.value(command);
    },
    Effect.catchTag("UnknownPlayer", () =>
      Effect.succeed("Account not found."),
    ),
    Effect.catchDefect((defect) =>
      Effect.as(
        Effect.logError("A Discord command failed", defect),
        "An unknown error occurred.",
      ),
    ),
  );

  const suggestValues = (type: unknown, typed: string) => {
    const config = isActivityType(type)
      ? getActivityThresholdConfig(type)
      : undefined;
    return config
      ? suggestThresholds(config, typed).map((value) => ({
          name: config.format(value),
          value: String(value),
        }))
      : undefined;
  };

  /** While they type. Nothing when there is nothing to search for yet. */
  const suggest = Effect.fn("Watch.suggest")(function* (
    option: string,
    typed: string,
    options: WatchCommand["options"],
  ) {
    if (option === "value") return suggestValues(options["activity"], typed);
    if (typed === "") return undefined;
    const names = yield* option === "rsn"
      ? queries.suggestPlayers(typed)
      : queries.suggestClans(typed);
    return names.map((name): Suggestion => ({ name, value: name }));
  }, orUndefined("Suggesting"));

  return { replyTo, suggest };
});
