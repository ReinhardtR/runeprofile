import type { ActivityType } from "@runeprofile/domain/activity";
import {
  FILTERABLE_ACTIVITY_TYPES,
  THRESHOLD_ACTIVITY_TYPES,
  getActivityThresholdConfig,
  getActivityTypeLabel,
} from "@runeprofile/runescape/activity-filters";

import { STRING, SUB_COMMAND, SUB_COMMAND_GROUP } from "./option-types.ts";

/** The numbers that Discord has for these. */
const IN_A_SERVER = 0;
const MANAGE_CHANNELS = 1 << 4;

interface Option {
  readonly name: string;
  readonly description: string;
  readonly required?: boolean;
  /** Discord asks us what to suggest, while they type. */
  readonly autocomplete?: boolean;
  readonly choices?: ReadonlyArray<{
    readonly name: string;
    readonly value: string;
  }>;
}

const text = (option: Option) => ({
  type: STRING,
  ...option,
});

const command = (
  name: string,
  description: string,
  options?: ReadonlyArray<Option>,
) => ({
  type: SUB_COMMAND,
  name,
  description,
  ...(options && { options: options.map(text) }),
});

const group = (
  name: string,
  description: string,
  options: ReadonlyArray<ReturnType<typeof command>>,
) => ({
  type: SUB_COMMAND_GROUP,
  name,
  description,
  options,
});

const rsn: Option = {
  name: "rsn",
  description: "Player In-game Name",
  required: true,
  autocomplete: true,
};

const clan: Option = {
  name: "clan",
  description: "Clan name",
  required: true,
  autocomplete: true,
};

const activity = (
  description: string,
  types: ReadonlyArray<ActivityType> = FILTERABLE_ACTIVITY_TYPES,
  nameOf: (type: ActivityType) => string = getActivityTypeLabel,
): Option => ({
  name: "activity",
  description,
  required: true,
  choices: types.map((type) => ({ name: nameOf(type), value: type })),
});

const withUnit = (type: ActivityType) =>
  `${getActivityTypeLabel(type)} (${getActivityThresholdConfig(type)?.unit})`;

/** Discord only knows about a change once `registerCommands` has run. */
export const WATCH = {
  name: "watch",
  description:
    "Watch players or clans, and automatically send their activities in this channel.",
  default_member_permissions: MANAGE_CHANNELS,
  contexts: [IN_A_SERVER],
  options: [
    group("player", "Manage player watch list", [
      command("add", "Add a player to your watch list", [rsn]),
      command("remove", "Remove a player from your watch list", [rsn]),
      command("list", "List all players you're watching"),
    ]),
    group("clan", "Manage clan watch list", [
      command("add", "Add a clan to your watch list", [clan]),
      command("remove", "Remove a clan from your watch list", [clan]),
      command("list", "List all clans you're watching"),
    ]),
    group("filter", "Manage activity filters for this channel", [
      command("allow", "Only receive this activity type in this channel", [
        activity("Activity type to allow"),
      ]),
      command("block", "Stop receiving this activity type in this channel", [
        activity("Activity type to block"),
      ]),
      command(
        "threshold",
        "Only send an activity when it meets a minimum value (e.g. level 50+)",
        [
          activity(
            "Activity type to set a minimum for",
            THRESHOLD_ACTIVITY_TYPES,
            withUnit,
          ),
          {
            name: "value",
            description:
              "Minimum value — pick a suggestion or type your own (e.g. 50, 750k, 5m)",
            required: true,
            autocomplete: true,
          },
        ],
      ),
      command("remove", "Remove a filter from this channel", [
        activity("Activity filter to remove"),
        {
          name: "filter",
          description: "Which filter to remove (default: everything)",
          choices: [
            { name: "Everything", value: "all" },
            { name: "Allow/Block", value: "list" },
            { name: "Threshold", value: "threshold" },
          ],
        },
      ]),
      command("list", "List all activity filters for this channel"),
      command("reset", "Reset this channel back to the default filters"),
      command("clear", "Remove all activity filters from this channel"),
    ]),
    command("format", "Choose how activities look in this channel", [
      {
        name: "format",
        description:
          "Image cards, or smaller embeds with just text and an icon",
        required: true,
        choices: [
          { name: "Image cards (default)", value: "cards" },
          { name: "Embeds", value: "embeds" },
        ],
      },
    ]),
  ],
};
