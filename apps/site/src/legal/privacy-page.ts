import { type ArticleSection, articlePage } from "../article/article-page.ts";
import {
  Callout,
  Code,
  List,
  Paragraph,
  Strong,
  Table,
  TextLink,
} from "../article/article.ts";
import { DISCORD_INVITE_URL } from "../components/external-links.ts";
import { legalHead } from "./head.ts";

const SECTIONS: ReadonlyArray<ArticleSection> = [
  {
    id: "overview",
    title: "Overview",
    content: (h) => [
      Paragraph(h).children(
        "RuneProfile is a free, fan-made hobby project for tracking and sharing Old School RuneScape progress. This policy explains what data is collected by the website (runeprofile.com), the public API (api.runeprofile.com), the RuneProfile RuneLite plugin and the RuneProfile Discord bot, and what happens to it.",
      ),
      Callout(h, {
        variant: "note",
        title: "The short version",
        children:
          "RuneProfile stores the Old School RuneScape game data you choose to upload, plus the settings needed to run the Discord bot. There are no user accounts, no passwords, no email addresses, no advertising and no third-party tracking. Everything on a profile is public by design.",
      }),
    ],
  },
  {
    id: "game-data",
    title: "Game data you upload",
    content: (h) => [
      Paragraph(h).children(
        "The RuneLite plugin sends your in-game data to RuneProfile when you update your profile (manually or through Auto Sync). This is the only data you actively provide, and it is stored so your profile can be displayed:",
      ),
      List(h).children(
        h.li.children(
          "your RuneScape username and account type (main, ironman, hardcore, and so on);",
        ),
        h.li.children(
          "your clan name, rank, title and icon, the day you joined the clan, the name of its owner, and your group name;",
        ),
        h.li.children(
          "skill experience, quest progress and achievement diary progress;",
        ),
        h.li.children("combat achievement progress;"),
        h.li.children("collection log items and their quantities;"),
        h.li.children(
          "boss kill counts and personal bests stored by RuneLite's Chat Commands plugin;",
        ),
        h.li.children("valuable drops you record through the plugin;"),
        h.li.children(
          "how your skill experience and boss kill counts changed from day to day, and the names your account had since we started keeping track; and",
        ),
        h.li.children(
          "an activity history derived from the changes between updates (level ups, new collection log items, kill count milestones, completed quests and so on). If the plugin has no kill counts to send, they are looked up on the official hiscores.",
        ),
      ),
      Callout(h, {
        variant: "warning",
        title: "This data is public",
        children:
          "Profiles are public. Anyone can view them on the website and fetch them through the public API without logging in. Do not upload a profile if you do not want that information associated with your RuneScape username publicly.",
      }),
      Paragraph(h).children(
        "RuneProfile never asks for and never receives your Jagex account credentials, your email address, your real name, or any payment details.",
      ),
    ],
  },
  {
    id: "discord-data",
    title: "Discord bot data",
    content: (h) => [
      Paragraph(h).children(
        "The Discord bot stores the minimum needed to know where to post and what to post. When someone with the right permissions runs a ",
        Code(h).children("/watch"),
        " command, the bot stores:",
      ),
      Table(h, {
        label: "Discord bot data",
        headers: ["Data", "Why it is stored"],
        children: [
          h.tr.children(
            h.td
              .class("font-medium text-secondary-foreground")
              .children("Discord channel ID"),
            h.td.children(
              "To know which channel to send activity messages to.",
            ),
          ),
          h.tr.children(
            h.td
              .class("font-medium text-secondary-foreground")
              .children("Watched players and clans"),
            h.td.children(
              "The RuneProfile accounts and clan names a channel has subscribed to.",
            ),
          ),
          h.tr.children(
            h.td
              .class("font-medium text-secondary-foreground")
              .children("Channel filter settings"),
            h.td.children(
              "The allow/block lists and thresholds configured for that channel.",
            ),
          ),
        ],
      }),
      Paragraph(h).children(
        "Just as importantly, here is what the bot does ",
        Strong(h).children("not"),
        " store:",
      ),
      List(h).children(
        h.li.children(
          "message content - the bot cannot and does not read your chat;",
        ),
        h.li.children(
          "member lists, roles, nicknames, avatars or any other profile information about the people in your server;",
        ),
        h.li.children("voice data, attachments or direct messages; and"),
        h.li.children(
          "analytics about who uses which command. Command interactions are processed to run the command and are not retained beyond ordinary request logs.",
        ),
      ),
      Paragraph(h).children(
        "The bot only posts information that is already public on RuneProfile. It does not expose anything a visitor could not already see on the website.",
      ),
    ],
  },
  {
    id: "technical-data",
    title: "Technical data",
    content: (h) => [
      Paragraph(h).children(
        "Like any website, RuneProfile's hosting provider processes standard request data - IP address, user agent, requested URL, timestamp and response status. This is used to keep the service running, diagnose errors, apply rate limits and block abuse. It is handled by Cloudflare as part of serving and protecting the site, and is kept only for a short period.",
      ),
      Paragraph(h).children(
        "RuneProfile does not use advertising, third-party analytics, tracking pixels or tracking cookies. The website keeps a few things in your browser's local storage, which never leave your device: which site-wide notices you have dismissed, whether characters move, and whether you want to see virtual levels. If you log in to change how your profile looks, a cookie keeps you logged in for 7 days, and the look you are trying out is kept in that browser tab.",
      ),
    ],
  },
  {
    id: "how-data-is-used",
    title: "How the data is used",
    content: (h) => [
      Paragraph(h).children("Collected data is used only to:"),
      List(h).children(
        h.li.children("display profiles, clans and groups on the website;"),
        h.li.children("serve the public API;"),
        h.li.children("generate activity messages for the Discord bot;"),
        h.li.children(
          "build hiscores and similar aggregate views of public data; and",
        ),
        h.li.children("keep the service secure, available and free of abuse."),
      ),
      Paragraph(h).children(
        "Data is never sold, rented, or handed over to advertisers or data brokers.",
      ),
    ],
  },
  {
    id: "processors",
    title: "Who processes the data",
    content: (h) => [
      Paragraph(h).children(
        "RuneProfile relies on a small number of infrastructure providers, who process data on its behalf:",
      ),
      List(h).children(
        h.li.children(
          Strong(h).children("Cloudflare"),
          " - hosting, CDN, storage and DDoS protection.",
        ),
        h.li.children(
          Strong(h).children("PlanetScale"),
          " - the database where profiles and bot settings are stored.",
        ),
        h.li.children(
          Strong(h).children("Discord"),
          " - delivery of the bot's messages, governed by ",
          TextLink(h, "https://discord.com/privacy").children(
            "Discord's privacy policy",
          ),
          ".",
        ),
        h.li.children(
          Strong(h).children("Patreon"),
          " - memberships. Payments go to Patreon directly; RuneProfile never sees your payment details. If you connect your Patreon to a profile, RuneProfile stores your Patreon user id and membership tier with it, and nothing else from your Patreon account. Disconnecting removes both.",
        ),
      ),
      Paragraph(h).children(
        "Data may also be disclosed where legally required, or where necessary to investigate abuse of the service.",
      ),
    ],
  },
  {
    id: "retention",
    title: "Retention",
    content: (h) =>
      List(h).children(
        h.li.children(
          Strong(h).children("Profile data"),
          " is kept until the profile is deleted. Each update overwrites the previous state, except for the history of your experience, kill counts and names.",
        ),
        h.li.children(
          Strong(h).children("Activity history"),
          " is kept alongside the profile and is removed when the profile is deleted.",
        ),
        h.li.children(
          Strong(h).children("Banned accounts"),
          " - a code that stands for the account, the last known name and the reason are kept while the ban lasts, also when the profile is deleted. A new profile that is refused because its data can't be from the real game is remembered the same way.",
        ),
        h.li.children(
          Strong(h).children("Discord watches and settings"),
          " are kept until the watch is removed, the channel is deleted, or the bot is removed from the server.",
        ),
        h.li.children(
          Strong(h).children("Request logs"),
          " are kept only briefly by the hosting provider for security and debugging.",
        ),
      ),
  },
  {
    id: "your-choices",
    title: "Your choices and rights",
    content: (h) => [
      Paragraph(h).children(
        "Uploading a profile is entirely voluntary, and you stay in control of it:",
      ),
      List(h).children(
        h.li.children(
          Strong(h).children("Delete your profile"),
          " - use the ",
          Strong(h).children("Delete Profile"),
          " button in the plugin's Profile tab. This permanently removes your profile and all of its history. Once deleted, the Discord bot has nothing left to report about you.",
        ),
        h.li.children(
          Strong(h).children("Delete individual drops"),
          " - manage them from the plugin's Drops tab.",
        ),
        h.li.children(
          Strong(h).children("Stop uploading"),
          " - turn off Auto Sync or uninstall the plugin, and nothing further is sent.",
        ),
        h.li.children(
          Strong(h).children("Stop the bot"),
          " - remove the watch with ",
          Code(h).children("/watch player remove"),
          " or ",
          Code(h).children("/watch clan remove"),
          ", or remove the bot from the server.",
        ),
      ),
      Paragraph(h).children(
        "Depending on where you live you may have rights to access, correct, export or erase data about you, and to object to its processing. Because RuneProfile holds no personal identifiers beyond your public RuneScape username, deleting your profile satisfies most of these directly. For anything else, ask in the Discord server and it will be handled manually.",
      ),
    ],
  },
  {
    id: "children",
    title: "Children",
    content: (h) =>
      Paragraph(h).children(
        "RuneProfile is not directed at children under the minimum age required to use Discord in their country (13 in most places, higher in some). RuneProfile does not knowingly collect data from anyone below that age. If you believe a profile belongs to a child below it, get in touch and it will be removed.",
      ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    content: (h) =>
      Paragraph(h).children(
        "This policy may be updated as RuneProfile changes. The date at the top of this page shows when it was last revised, and significant changes will be announced in the Discord server.",
      ),
  },
  {
    id: "contact",
    title: "Contact",
    content: (h) =>
      Paragraph(h).children(
        "For privacy questions, data removal requests, or anything else, reach out in the RuneProfile Discord server: ",
        TextLink(h, DISCORD_INVITE_URL).children(DISCORD_INVITE_URL),
        ".",
      ),
  },
];

export const PrivacyPage = articlePage({
  name: "PrivacyPage",
  title: "Privacy Policy",
  intro:
    "What the RuneProfile website, public API, RuneLite plugin and Discord bot collect - and what they don't.",
  lastUpdated: "31 December 2026",
  head: legalHead({
    title: "Privacy Policy",
    description:
      "What data the RuneProfile website, public API, RuneLite plugin and Discord bot collect, and how it is used.",
  }),
  sections: SECTIONS,
});
