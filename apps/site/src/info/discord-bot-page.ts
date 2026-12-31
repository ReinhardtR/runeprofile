import levelUpCard from "#assets/discord-cards/level-up.webp";
import questCard from "#assets/discord-cards/quest.webp";
import valuableDropCard from "#assets/discord-cards/valuable-drop.webp";
import logo from "#assets/misc/logo.webp";
import { Array, Predicate } from "effect";
import type { Html } from "effect/ui/html";

import {
  DEFAULT_CHANNEL_SETTINGS,
  THRESHOLD_ACTIVITY_TYPES,
  getActivityThresholdConfig,
  getActivityTypeLabel,
} from "@runeprofile/runescape/activity-filters";

import { type ArticleSection, articlePage } from "../article/article-page.ts";
import {
  Code,
  Faq,
  List,
  Paragraph,
  type Question,
  Strong,
  Subheading,
  Table,
  TextLink,
} from "../article/article.ts";
import { BigLink, JoinDiscord } from "../components/big-link.ts";
import { DISCORD_BOT_INVITE_URL } from "../components/external-links.ts";
import { CheckIcon, CloseIcon, DiscordIcon } from "../components/icons.ts";
import { canonical } from "../layout/head.ts";
import { AppRoute } from "../routes.ts";

// Real cards, drawn by the bot's own renderer.
const EXAMPLE_CARDS = [
  { src: levelUpCard, alt: "Card: pgn reached level 99 in Slayer" },
  {
    src: valuableDropCard,
    alt: "Card: pgn received a Dragon warhammer worth 12,349,468 gp",
  },
  {
    src: questCard,
    alt: "Card: pgn completed Desert Treasure II - The Fallen Empire",
  },
];

/** The bot's message as Discord shows it. */
const DiscordPreview = <M>(h: Html.H<M>) =>
  h.div
    .class(
      "my-6 rounded-lg border border-border bg-[#1a1a1e] px-4 py-3.5 shadow-md",
    )
    .children(
      h.div.class("flex gap-3.5").children(
        h.img
          .attrs({ src: logo, alt: "RuneProfile bot avatar" })
          .class(
            "mt-0.5 size-10 shrink-0 rounded-full bg-[#242429] object-contain p-1",
          ),
        h.div.class("min-w-0 flex-1").children(
          h.div
            .class("flex flex-wrap items-baseline gap-x-2")
            .children(
              h.span
                .class("font-medium text-[#ad1457]")
                .children("RuneProfile"),
              h.span
                .class(
                  "rounded-sm bg-[#5865f2] px-1 py-px text-[10px] font-semibold text-white",
                )
                .children("APP"),
              h.span
                .class("text-xs text-[#82838b]")
                .children("12/07/2026, 18:24"),
            ),
          h.div.class("mt-1.5 space-y-2").children(
            EXAMPLE_CARDS.map((card) =>
              h.div
                .key(card.src)
                .class(
                  "max-w-md rounded border-l-4 border-l-[#0d0d0c] bg-[#242429] p-3",
                )
                .children(
                  h.img
                    .attrs({ ...card, width: "800", height: "231" })
                    .class("h-auto w-full"),
                ),
            ),
          ),
        ),
      ),
    );

const FILTER_EXAMPLE_OUTCOMES = [
  {
    activity: "Level 92 in Slayer",
    sent: true,
    reason: "at or above the level 50 threshold",
  },
  {
    activity: "Level 47 in Fishing",
    sent: false,
    reason: "below the level 50 threshold",
  },
  {
    activity: "Completed Desert Treasure II (Grandmaster)",
    sent: true,
    reason: "at or above the Experienced threshold",
  },
  {
    activity: "Completed Cook's Assistant (Novice)",
    sent: false,
    reason: "below the Experienced threshold",
  },
  {
    activity: "Completed a Grandmaster combat achievement task",
    sent: true,
    reason: "at or above the Master threshold",
  },
  {
    activity: "Completed an Easy combat achievement task",
    sent: false,
    reason: "below the Master threshold",
  },
  {
    activity: "New collection log item",
    sent: true,
    reason: "no filter set for this type",
  },
];

const FilterExample = <M>(h: Html.H<M>) =>
  h.div
    .class("mt-4 overflow-hidden rounded-lg border border-border bg-card")
    .children(
      h.p
        .class(
          "border-b border-border bg-muted/40 px-4 py-2.5 text-sm font-semibold text-secondary-foreground",
        )
        .children("Example — a channel with the default filters"),
      h.ul.class("divide-y divide-border").children(
        FILTER_EXAMPLE_OUTCOMES.map((outcome) =>
          h.li
            .key(outcome.activity)
            .class(
              "flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm",
            )
            .children(
              h.span
                .class(
                  "inline-flex w-20 items-center gap-1 font-medium",
                  outcome.sent ? "text-green-500" : "text-muted-foreground",
                )
                .children(
                  outcome.sent
                    ? CheckIcon(h).class("size-3.5")
                    : CloseIcon(h).class("size-3.5"),
                  outcome.sent ? "Sent" : "Hidden",
                ),
              h.span
                .class("text-secondary-foreground")
                .children(outcome.activity),
              h.span
                .class("text-muted-foreground")
                .children("— ", outcome.reason),
            ),
        ),
      ),
    );

const COMMAND_GROUPS = [
  {
    title: "Player watches",
    commands: [
      {
        command: "/watch player add [name]",
        description: "watch a player in the current channel.",
      },
      {
        command: "/watch player remove [name]",
        description: "stop watching a player.",
      },
      {
        command: "/watch player list",
        description: "list watched players in the current channel.",
      },
    ],
  },
  {
    title: "Clan watches",
    commands: [
      {
        command: "/watch clan add [name]",
        description: "watch a clan in the current channel.",
      },
      {
        command: "/watch clan remove [name]",
        description: "stop watching a clan.",
      },
      {
        command: "/watch clan list",
        description: "list watched clans in the current channel.",
      },
    ],
  },
  {
    title: "Activity filters",
    commands: [
      {
        command: "/watch filter allow [activity]",
        description:
          "add an activity type to the allow list — only allowed types are sent.",
      },
      {
        command: "/watch filter block [activity]",
        description:
          "add an activity type to the block list — everything except blocked types is sent.",
      },
      {
        command: "/watch filter threshold [activity] [value]",
        description:
          "only send an activity when it meets a minimum value (e.g. level 50+, or quest difficulty Experienced+). Values accept shorthand like 750k or 5m.",
      },
      {
        command: "/watch filter remove [activity] [filter]",
        description:
          "remove filters for an activity type — everything, or just its allow/block or threshold.",
      },
      {
        command: "/watch filter list",
        description: "list active filters for this channel.",
      },
      {
        command: "/watch filter reset",
        description: "reset to the default filters.",
      },
      {
        command: "/watch filter clear",
        description: "remove all filters.",
      },
    ],
  },
  {
    title: "Activity format",
    commands: [
      {
        command: "/watch format [format]",
        description:
          "choose between image cards (the default) and embeds, which are smaller and show just the text and an icon.",
      },
    ],
  },
];

const THRESHOLD_ROWS = THRESHOLD_ACTIVITY_TYPES.flatMap((type) => {
  const config = getActivityThresholdConfig(type);
  if (!config) return [];
  const { suggestions, unit, format } = config;
  const middle = Math.floor(suggestions.length / 2);
  const examples = Array.dedupe(
    [suggestions[0], suggestions[middle], suggestions.at(-1)].filter(
      Predicate.isNotUndefined,
    ),
  );
  return [
    {
      label: getActivityTypeLabel(type),
      unit,
      examples: examples.map(format).join(", "),
    },
  ];
});

const DEFAULT_FILTER_ITEMS = THRESHOLD_ACTIVITY_TYPES.flatMap((type) => {
  const threshold = DEFAULT_CHANNEL_SETTINGS.filters.thresholds[type];
  const config = getActivityThresholdConfig(type);
  if (threshold === undefined || !config) return [];
  return [
    {
      label: getActivityTypeLabel(type),
      detail: `minimum ${config.format(threshold)}`,
    },
  ];
});

const CommandList = <M>(
  h: Html.H<M>,
  commands: (typeof COMMAND_GROUPS)[number]["commands"],
) =>
  h.div
    .class(
      "mt-3 divide-y divide-border overflow-hidden rounded-lg border border-border bg-card",
    )
    .children(
      commands.map(({ command, description }) =>
        h.div
          .key(command)
          .class(
            "gap-x-6 gap-y-1 px-4 py-3 sm:grid sm:grid-cols-[minmax(0,20rem)_1fr] sm:items-baseline",
          )
          .children(
            h.code
              .class(
                "font-mono text-[0.85rem] font-medium text-secondary-foreground",
              )
              .children(command),
            h.p
              .class("mt-1 text-sm leading-6 text-muted-foreground sm:mt-0")
              .children(description),
          ),
      ),
    );

const FAQ_ITEMS: ReadonlyArray<Question> = [
  {
    question: "Why is the bot not sending any messages?",
    answer: (h) => [
      "Check the bot's ",
      TextLink(h, "#permissions").children("permissions"),
      " in the channel. A private channel is hidden from the bot until you add it to that channel. Once the permissions are fixed, the next activity is posted right away. If the bot was locked out for more than a day, it only tries the channel once an hour, so activities in the first hour after the fix can be missed. If the permissions are fine, the channel's ",
      TextLink(h, "#filters").children("filters"),
      " might be hiding the activity.",
    ],
  },
  {
    question: "Can I get embeds instead of image cards?",
    answer: (h) => [
      "Yes, run ",
      Code(h).children("/watch format"),
      " in the channel and pick Embeds. It only changes that channel, and you can switch back the same way.",
    ],
  },
  {
    question: "Why do I get embeds instead of image cards?",
    answer: (h) => [
      "The bot is most likely missing the ",
      Strong(h).children("Attach Files"),
      " permission in that channel. Once you allow it, the next activity comes as a card, or within an hour if it was missing for more than a day. The bot also sends an embed when a card can't be drawn, or when the channel was switched to embeds with ",
      Code(h).children("/watch format"),
      ".",
    ],
  },
  {
    question:
      "I updated my profile after a long break, where are my activities?",
    answer: () => [
      "When a single update has more than 50 activities for a channel, the bot skips them so it doesn't flood the channel. You can still see them on your profile.",
    ],
  },
  {
    question:
      "I got a new collection log item, why is the bot not sending a message for it?",
    answer: (h) => [
      "The bot works as a side effect of your profile updates, so it sends the message once the new item is on your profile. Auto Sync helps here, as new collection log items are updated to your profile instantly - assuming it's set up correctly. See the ",
      TextLink(h, `${AppRoute.Guide.href()}#updating-profile`).children(
        "guide",
      ),
      " if you're running into this.",
    ],
  },
  {
    question: "I did an activity and the bot is not sending a message for it?",
    answer: () => [
      "The bot requires a profile update to detect the changes. If you're playing on mobile, these are sent when you log in to RuneLite and the profile is updated (manually or when Auto Sync triggers).",
    ],
  },
];

const SECTIONS: ReadonlyArray<ArticleSection> = [
  {
    id: "overview",
    title: "Overview",
    content: (h) => [
      Paragraph(h).children(
        "The RuneProfile Discord bot sends activity messages directly to your Discord server. Get notified when clan members or tracked players level up, receive valuable drops, complete quests and combat achievement tasks, obtain collection log items, and more.",
      ),
      Paragraph(h).children("Each activity is posted as an image card:"),
      DiscordPreview(h),
    ],
  },
  {
    id: "features",
    title: "Features",
    content: (h) =>
      List(h).children(
        h.li.children(
          Strong(h).children("Activity cards"),
          " - every activity comes as an image with the player's 3D model on it. Players without one get a default character, see ",
          TextLink(h, `${AppRoute.Guide.href()}#update-model`).children(
            "how to upload yours",
          ),
          ". Prefer something smaller? Switch a channel to embeds with ",
          Code(h).children("/watch format"),
          ".",
        ),
        h.li.children(
          Strong(h).children("Watch players"),
          " - get notified about activity from specific players.",
        ),
        h.li.children(
          Strong(h).children("Watch clans"),
          " - get notified about activity from an entire clan.",
        ),
        h.li.children(
          Strong(h).children("Per-channel configuration"),
          " - set up different watches in different channels.",
        ),
        h.li.children(
          Strong(h).children("Activity filters"),
          " - allow or block specific activity types per channel, or set minimum thresholds (e.g. only level-ups at 50+).",
        ),
      ),
  },
  {
    id: "commands",
    title: "Commands",
    content: (h) =>
      COMMAND_GROUPS.map((group) =>
        h.div
          .key(group.title)
          .children(
            Subheading(h).children(group.title),
            CommandList(h, group.commands),
          ),
      ),
  },
  {
    id: "filters",
    title: "Activity filters",
    content: (h) => [
      Paragraph(h).children(
        "Each channel decides which activities it receives. There are two kinds of filter, and they work together:",
      ),
      List(h).children(
        h.li.children(
          Strong(h).children("Allow / block"),
          " - control which activity types are sent. A channel is either a block list (every type is sent except the ones you block) or an allow list (only the types you allow are sent). Adding the other kind of filter switches the channel over and clears the old list.",
        ),
        h.li.children(
          Strong(h).children("Thresholds"),
          " - for activity types with a meaningful value, set a minimum so only activities at or above it are sent. Thresholds apply on top of the allow/block filters.",
        ),
      ),
      FilterExample(h),
      Paragraph(h).children(
        "Thresholds can be set on these activity types (other types, like new collection log items, support allow/block only):",
      ),
      Table(h, {
        label: "Thresholds",
        headers: ["Activity", "Threshold", "Example values"],
        children: THRESHOLD_ROWS.map((row) =>
          h.tr
            .key(row.label)
            .children(
              h.td
                .class("font-medium text-secondary-foreground")
                .children(row.label),
              h.td.children("minimum ", row.unit),
              h.td.children(row.examples),
            ),
        ),
      }),
      Paragraph(h).children(
        "Until you customize a channel's filters, these defaults apply:",
      ),
      List(h).children(
        DEFAULT_FILTER_ITEMS.map((filter) =>
          h.li
            .key(filter.label)
            .children(Strong(h).children(filter.label), ` - ${filter.detail}`),
        ),
      ),
      Paragraph(h).children(
        "Individual combat achievement tasks default to a ",
        Strong(h).children("Master"),
        " minimum in every channel — including channels configured before task activities existed — since some bosses have a lot of easy tasks. Lower it (e.g. ",
        Code(h).children("/watch filter threshold [activity] [value]"),
        ") or remove it to receive lower-tier tasks too; tier completions like reaching a new Combat Achievement tier are unaffected.",
      ),
      Paragraph(h).children(
        "Run ",
        Code(h).children("/watch filter reset"),
        " at any time to return to these defaults, or ",
        Code(h).children("/watch filter clear"),
        " to remove all filters and receive everything.",
      ),
    ],
  },
  {
    id: "setup",
    title: "Setup",
    content: (h) => [
      Paragraph(h).children(
        "Add the bot to your Discord server, then use the ",
        Code(h).children("/watch"),
        " command in the channel where you want to receive messages.",
      ),
      BigLink(h, {
        href: DISCORD_BOT_INVITE_URL,
        variant: "outline",
        children: [DiscordIcon(h).class("mr-2 h-5 w-5"), "Add Discord Bot"],
      }),
      Subheading(h)
        .id("permissions")
        .class("scroll-mt-24")
        .children("Permissions"),
      Paragraph(h).children(
        "The bot needs these permissions in every channel it posts in. Most servers already allow them for everyone.",
      ),
      List(h).children(
        h.li.children(
          Strong(h).children("View Channel"),
          " and ",
          Strong(h).children("Send Messages"),
          " - to post in the channel at all.",
        ),
        h.li.children(
          Strong(h).children("Embed Links"),
          " - to show the activities.",
        ),
        h.li.children(
          Strong(h).children("Attach Files"),
          " - to post the image cards. Without it, you get embeds instead.",
        ),
      ),
    ],
  },
  {
    id: "support",
    title: "Support",
    content: (h) => [
      Paragraph(h).children(
        "If you have questions, run into issues or wanna provide feedback, join the Discord server.",
      ),
      JoinDiscord(h),
    ],
  },
  {
    id: "faq",
    title: "FAQ",
    content: (h) => Faq(h, FAQ_ITEMS),
  },
];

export const DiscordBotPage = articlePage({
  name: "DiscordBotPage",
  title: "Discord Bot",
  intro:
    "Get RuneProfile activity - level ups, drops, quests and collection log items - posted straight to your Discord server.",
  head: [canonical(AppRoute.DiscordBot.href())],
  sections: SECTIONS,
});
