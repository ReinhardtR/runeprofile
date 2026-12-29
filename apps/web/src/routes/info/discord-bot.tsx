import { createFileRoute } from "@tanstack/react-router";
import { Check, X } from "lucide-react";

import {
  ACTIVITY_FILTER_META,
  type ActivityEventTypeValue,
  DEFAULT_CHANNEL_SETTINGS,
  THRESHOLD_ACTIVITY_TYPES,
  getActivityThresholdConfig,
  getActivityTypeLabel,
} from "@runeprofile/runescape";

import LevelUpCard from "~/core/assets/discord-cards/level-up.webp";
import QuestCard from "~/core/assets/discord-cards/quest.webp";
import ValuableDropCard from "~/core/assets/discord-cards/valuable-drop.webp";
import Logo from "~/core/assets/misc/logo.png";
import {
  type CommandItem,
  type FaqItem,
  GuideCode,
  GuideCommandList,
  GuideFaq,
  GuideHeading,
  GuideLink,
  GuideList,
  GuideParagraph,
  GuideSection,
  GuideSubheading,
  GuideTable,
  GuideTableOfContents,
  useActiveSection,
} from "~/features/info";
import { Footer, Header } from "~/layouts";
import { AddDiscordBotButton } from "~/shared/components/AddDiscordBotButton";
import { JoinDiscordButton } from "~/shared/components/JoinDiscordButton";
import { cn } from "~/shared/utils";

export const Route = createFileRoute("/info/discord-bot")({
  component: RouteComponent,
});

interface Section {
  id: string;
  title: string;
  content: React.ReactNode;
}

/* -------------------------------------------------------------------------- */
/*  Discord message mock                                                      */
/* -------------------------------------------------------------------------- */

// Colors sampled from a real Discord screenshot of the bot's messages.
const DiscordMock: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="my-6 rounded-lg border border-border bg-[#1a1a1e] px-4 py-3.5 shadow-md">
      <div className="flex gap-3.5">
        <img
          src={Logo}
          alt="RuneProfile bot avatar"
          className="mt-0.5 size-10 shrink-0 rounded-full bg-[#242429] object-contain p-1"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium text-[#ad1457]">RuneProfile</span>
            <span className="rounded-sm bg-[#5865f2] px-1 py-px text-[10px] font-semibold text-white">
              APP
            </span>
            <span className="text-xs text-[#82838b]">12/07/2026, 18:24</span>
          </div>
          <div className="mt-1.5 space-y-2">{children}</div>
        </div>
      </div>
    </div>
  );
};

// Real cards, drawn by the bot's own renderer.
const EXAMPLE_CARDS = [
  { src: LevelUpCard, alt: "Card: pgn reached level 99 in Slayer" },
  {
    src: ValuableDropCard,
    alt: "Card: pgn received a Dragon warhammer worth 12,349,468 gp",
  },
  {
    src: QuestCard,
    alt: "Card: pgn completed Desert Treasure II - The Fallen Empire",
  },
];

const DiscordPreview: React.FC = () => (
  <DiscordMock>
    {EXAMPLE_CARDS.map((card) => (
      <div
        key={card.src}
        className="max-w-md rounded border-l-4 border-l-[#0d0d0c] bg-[#242429] p-3"
      >
        <img
          src={card.src}
          alt={card.alt}
          width={800}
          height={231}
          className="h-auto w-full"
        />
      </div>
    ))}
  </DiscordMock>
);

/* -------------------------------------------------------------------------- */
/*  Worked filter example                                                     */
/* -------------------------------------------------------------------------- */

type FilterOutcome = {
  activity: React.ReactNode;
  sent: boolean;
  reason: string;
};

const FILTER_EXAMPLE_OUTCOMES: FilterOutcome[] = [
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

const FilterExample: React.FC = () => (
  <div className="mt-4 overflow-hidden rounded-lg border border-border bg-card">
    <p className="border-b border-border bg-muted/40 px-4 py-2.5 text-sm font-semibold text-secondary-foreground">
      Example — a channel with the default filters
    </p>
    <ul className="divide-y divide-border">
      {FILTER_EXAMPLE_OUTCOMES.map((outcome, index) => (
        <li
          key={index}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm"
        >
          <span
            className={cn(
              "inline-flex w-20 items-center gap-1 font-medium",
              outcome.sent ? "text-green-500" : "text-muted-foreground",
            )}
          >
            {outcome.sent ? (
              <Check className="size-3.5" />
            ) : (
              <X className="size-3.5" />
            )}
            {outcome.sent ? "Sent" : "Hidden"}
          </span>
          <span className="text-secondary-foreground">{outcome.activity}</span>
          <span className="text-muted-foreground">— {outcome.reason}</span>
        </li>
      ))}
    </ul>
  </div>
);

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

const COMMAND_GROUPS: { title: string; commands: CommandItem[] }[] = [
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

// Registry-driven: label, unit and example values come from the threshold
// configs, so this table stays correct as activity types evolve.
const THRESHOLD_ROWS = THRESHOLD_ACTIVITY_TYPES.flatMap((type) => {
  const config = ACTIVITY_FILTER_META[type].threshold;
  if (!config) return [];
  const { suggestions } = config;
  const samples = [
    suggestions[0],
    suggestions[Math.floor(suggestions.length / 2)],
    suggestions[suggestions.length - 1],
  ]
    .filter((value, index, arr) => arr.indexOf(value) === index)
    .map((value) => config.format(value));
  return [
    {
      label: getActivityTypeLabel(type),
      unit: config.unit,
      examples: samples.join(", "),
    },
  ];
});

const DEFAULT_FILTER_ITEMS = Object.entries(
  DEFAULT_CHANNEL_SETTINGS.filters.thresholds,
).map(([type, threshold]) => {
  const activityType = type as ActivityEventTypeValue;
  const config = getActivityThresholdConfig(activityType);
  return {
    label: getActivityTypeLabel(activityType),
    detail: config ? `minimum ${config.format(threshold)}` : "",
  };
});

const FAQ_ITEMS: FaqItem[] = [
  {
    question: "Why is the bot not sending any messages?",
    answer: (
      <>
        Check the bot's <GuideLink href="#permissions">permissions</GuideLink>{" "}
        in the channel. A private channel is hidden from the bot until you add
        it to that channel. Once the permissions are fixed, the next activity is
        posted right away. If the bot was locked out for more than a day, it
        only tries the channel once an hour, so activities in the first hour
        after the fix can be missed. If the permissions are fine, the channel's{" "}
        <GuideLink href="#filters">filters</GuideLink> might be hiding the
        activity.
      </>
    ),
  },
  {
    question: "Can I get embeds instead of image cards?",
    answer: (
      <>
        Yes, run <GuideCode>/watch format</GuideCode> in the channel and pick
        Embeds. It only changes that channel, and you can switch back the same
        way.
      </>
    ),
  },
  {
    question: "Why do I get embeds instead of image cards?",
    answer: (
      <>
        The bot is most likely missing the{" "}
        <b className="text-secondary-foreground">Attach Files</b> permission in
        that channel. Once you allow it, the next activity comes as a card, or
        within an hour if it was missing for more than a day. The bot also sends
        an embed when a card can't be drawn, or when the channel was switched to
        embeds with <GuideCode>/watch format</GuideCode>.
      </>
    ),
  },
  {
    question:
      "I updated my profile after a long break, where are my activities?",
    answer: (
      <>
        When a single update has more than 50 activities for a channel, the bot
        skips them so it doesn't flood the channel. You can still see them on
        your profile.
      </>
    ),
  },
  {
    question:
      "I got a new collection log item, why is the bot not sending a message for it?",
    answer: (
      <>
        The bot works as a side effect of your profile updates, so it sends the
        message once the new item is on your profile. Auto Sync helps here, as
        new collection log items are updated to your profile instantly -
        assuming it's set up correctly. See the{" "}
        <GuideLink to="/info/guide" hash="updating-profile">
          guide
        </GuideLink>{" "}
        if you're running into this.
      </>
    ),
  },
  {
    question: "I did an activity and the bot is not sending a message for it?",
    answer: (
      <>
        The bot requires a profile update to detect the changes. If you're
        playing on mobile, these are sent when you log in to RuneLite and the
        profile is updated (manually or when Auto Sync triggers).
      </>
    ),
  },
];

const SECTIONS: Section[] = [
  {
    id: "overview",
    title: "Overview",
    content: (
      <>
        <GuideParagraph>
          The RuneProfile Discord bot sends activity messages directly to your
          Discord server. Get notified when clan members or tracked players
          level up, receive valuable drops, complete quests and combat
          achievement tasks, obtain collection log items, and more.
        </GuideParagraph>
        <GuideParagraph>
          Each activity is posted as an image card:
        </GuideParagraph>
        <DiscordPreview />
      </>
    ),
  },
  {
    id: "features",
    title: "Features",
    content: (
      <GuideList>
        <li>
          <b className="text-secondary-foreground">Activity cards</b> - every
          activity comes as an image with the player's 3D model on it. Players
          without one get a default character, see{" "}
          <GuideLink to="/info/guide" hash="update-model">
            how to upload yours
          </GuideLink>
          . Prefer something smaller? Switch a channel to embeds with{" "}
          <GuideCode>/watch format</GuideCode>.
        </li>
        <li>
          <b className="text-secondary-foreground">Watch players</b> - get
          notified about activity from specific players.
        </li>
        <li>
          <b className="text-secondary-foreground">Watch clans</b> - get
          notified about activity from an entire clan.
        </li>
        <li>
          <b className="text-secondary-foreground">Per-channel configuration</b>{" "}
          - set up different watches in different channels.
        </li>
        <li>
          <b className="text-secondary-foreground">Activity filters</b> - allow
          or block specific activity types per channel, or set minimum
          thresholds (e.g. only level-ups at 50+).
        </li>
      </GuideList>
    ),
  },
  {
    id: "commands",
    title: "Commands",
    content: (
      <>
        {COMMAND_GROUPS.map((group) => (
          <div key={group.title}>
            <GuideSubheading>{group.title}</GuideSubheading>
            <GuideCommandList items={group.commands} />
          </div>
        ))}
      </>
    ),
  },
  {
    id: "filters",
    title: "Activity filters",
    content: (
      <>
        <GuideParagraph>
          Each channel decides which activities it receives. There are two kinds
          of filter, and they work together:
        </GuideParagraph>
        <GuideList>
          <li>
            <b className="text-secondary-foreground">Allow / block</b> - control
            which activity types are sent. A channel is either a block list
            (every type is sent except the ones you block) or an allow list
            (only the types you allow are sent). Adding the other kind of filter
            switches the channel over and clears the old list.
          </li>
          <li>
            <b className="text-secondary-foreground">Thresholds</b> - for
            activity types with a meaningful value, set a minimum so only
            activities at or above it are sent. Thresholds apply on top of the
            allow/block filters.
          </li>
        </GuideList>

        <FilterExample />

        <GuideParagraph>
          Thresholds can be set on these activity types (other types, like new
          collection log items, support allow/block only):
        </GuideParagraph>
        <GuideTable headers={["Activity", "Threshold", "Example values"]}>
          {THRESHOLD_ROWS.map((row) => (
            <tr key={row.label}>
              <td className="font-medium text-secondary-foreground">
                {row.label}
              </td>
              <td>minimum {row.unit}</td>
              <td>{row.examples}</td>
            </tr>
          ))}
        </GuideTable>

        <GuideParagraph>
          Until you customize a channel's filters, these defaults apply:
        </GuideParagraph>
        <GuideList>
          {DEFAULT_FILTER_ITEMS.map((filter) => (
            <li key={filter.label}>
              <b className="text-secondary-foreground">{filter.label}</b>
              {filter.detail ? ` - ${filter.detail}` : null}
            </li>
          ))}
        </GuideList>
        <GuideParagraph>
          Individual combat achievement tasks default to a{" "}
          <b className="text-secondary-foreground">Master</b> minimum in every
          channel — including channels configured before task activities existed
          — since some bosses have a lot of easy tasks. Lower it (e.g.{" "}
          <GuideCode>/watch filter threshold [activity] [value]</GuideCode>) or
          remove it to receive lower-tier tasks too; tier completions like
          reaching a new Combat Achievement tier are unaffected.
        </GuideParagraph>
        <GuideParagraph>
          Run <GuideCode>/watch filter reset</GuideCode> at any time to return
          to these defaults, or <GuideCode>/watch filter clear</GuideCode> to
          remove all filters and receive everything.
        </GuideParagraph>
      </>
    ),
  },
  {
    id: "setup",
    title: "Setup",
    content: (
      <>
        <GuideParagraph>
          Add the bot to your Discord server, then use the{" "}
          <GuideCode>/watch</GuideCode> command in the channel where you want to
          receive messages.
        </GuideParagraph>
        <AddDiscordBotButton />

        <GuideSubheading id="permissions" className="scroll-mt-24">
          Permissions
        </GuideSubheading>
        <GuideParagraph>
          The bot needs these permissions in every channel it posts in. Most
          servers already allow them for everyone.
        </GuideParagraph>
        <GuideList>
          <li>
            <b className="text-secondary-foreground">View Channel</b> and{" "}
            <b className="text-secondary-foreground">Send Messages</b> - to post
            in the channel at all.
          </li>
          <li>
            <b className="text-secondary-foreground">Embed Links</b> - to show
            the activities.
          </li>
          <li>
            <b className="text-secondary-foreground">Attach Files</b> - to post
            the image cards. Without it, you get embeds instead.
          </li>
        </GuideList>
      </>
    ),
  },
  {
    id: "support",
    title: "Support",
    content: (
      <>
        <GuideParagraph>
          If you have questions, run into issues or wanna provide feedback, join
          the Discord server.
        </GuideParagraph>
        <JoinDiscordButton />
      </>
    ),
  },
  {
    id: "faq",
    title: "FAQ",
    content: <GuideFaq items={FAQ_ITEMS} />,
  },
];

const SECTION_IDS = SECTIONS.map((section) => section.id);
const TOC_ITEMS = SECTIONS.map(({ id, title }) => ({ id, title }));

function RouteComponent() {
  const activeId = useActiveSection(SECTION_IDS);

  return (
    <>
      <Header />
      <main className="container mx-auto max-w-6xl px-4 py-10 lg:py-14">
        <header className="mb-10">
          <h1 className="text-4xl font-extrabold tracking-tight text-secondary-foreground">
            Discord Bot
          </h1>
          <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
            Get RuneProfile activity - level ups, drops, quests and collection
            log items - posted straight to your Discord server.
          </p>
        </header>

        {/* Mobile table of contents */}
        <details className="mb-10 rounded-lg border border-border bg-card px-4 lg:hidden">
          <summary className="cursor-pointer list-none py-3 font-semibold text-secondary-foreground [&::-webkit-details-marker]:hidden">
            Table of Contents
          </summary>
          <ul className="mb-3 space-y-2">
            {TOC_ITEMS.map((item) => (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  className="text-muted-foreground transition-colors hover:text-secondary-foreground"
                >
                  {item.title}
                </a>
              </li>
            ))}
          </ul>
        </details>

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:gap-12">
          <article className="min-w-0 max-w-3xl">
            {SECTIONS.map((section) => (
              <GuideSection key={section.id}>
                <GuideHeading id={section.id}>{section.title}</GuideHeading>
                {section.content}
              </GuideSection>
            ))}
          </article>

          <aside className="hidden lg:block">
            <GuideTableOfContents
              items={TOC_ITEMS}
              activeId={activeId}
              className="sticky top-24"
            />
          </aside>
        </div>
      </main>
      <Footer />
    </>
  );
}
