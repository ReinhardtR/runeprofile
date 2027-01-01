import { type ArticleSection, articlePage } from "../article/article-page.ts";
import {
  Callout,
  List,
  Paragraph,
  Strong,
  TextLink,
} from "../article/article.ts";
import { DISCORD_INVITE_URL } from "../components/external-links.ts";
import { AppRoute } from "../routes.ts";
import { legalHead } from "./head.ts";

const SECTIONS: ReadonlyArray<ArticleSection> = [
  {
    id: "overview",
    title: "Overview",
    content: (h) => [
      Paragraph(h).children(
        "RuneProfile is a free, fan-made hobby project that lets Old School RuneScape players track and share their progress. These terms cover everything RuneProfile runs:",
      ),
      List(h).children(
        h.li.children("the website at runeprofile.com,"),
        h.li.children("the public API at api.runeprofile.com,"),
        h.li.children("the RuneProfile RuneLite plugin, and"),
        h.li.children("the RuneProfile Discord bot."),
      ),
      Paragraph(h).children(
        "By using any of these you agree to these terms. If you do not agree, please stop using them - uninstall the plugin, remove the bot from your server, or simply stop visiting the site.",
      ),
      Callout(h, {
        variant: "note",
        title: "Not affiliated with Jagex",
        children:
          "RuneProfile is an unofficial fan project. It is not affiliated with, endorsed by, or sponsored by Jagex Ltd., RuneLite, or Discord Inc. Old School RuneScape and its content are the property of Jagex Ltd.",
      }),
    ],
  },
  {
    id: "eligibility",
    title: "Who may use RuneProfile",
    content: (h) => [
      Paragraph(h).children(
        "You may use RuneProfile if you meet the minimum age required to use Discord in your country (13 in most places, higher in some). If you use the Discord bot, you must also follow Discord's ",
        TextLink(h, "https://discord.com/terms").children("Terms of Service"),
        " and ",
        TextLink(h, "https://discord.com/guidelines").children(
          "Community Guidelines",
        ),
        ".",
      ),
      Paragraph(h).children(
        "You may only upload data for Old School RuneScape accounts you play yourself. Uploading someone else's account data, or data you did not obtain by playing the game normally, is not allowed.",
      ),
    ],
  },
  {
    id: "profiles",
    title: "Your profile is public",
    content: (h) => [
      Paragraph(h).children(
        "When you upload a profile through the RuneLite plugin, that profile becomes publicly visible. Anyone can view it on the website and read it through the public API without logging in - there are no private profiles and no accounts or passwords.",
      ),
      Paragraph(h).children(
        "That includes your RuneScape username, account type, clan and group information, skills, quests, achievement diaries, combat achievements, collection log, tracked drops, and the activity history derived from those updates. Only upload what you are comfortable making public.",
      ),
      Paragraph(h).children(
        "You can remove your profile at any time using the ",
        Strong(h).children("Delete Profile"),
        " button in the plugin's Profile tab. See the ",
        TextLink(h, AppRoute.Privacy.href()).children("Privacy Policy"),
        " for what happens to your data afterwards.",
      ),
    ],
  },
  {
    id: "acceptable-use",
    title: "Acceptable use",
    content: (h) => [
      Paragraph(h).children("When using RuneProfile, do not:"),
      List(h).children(
        h.li.children(
          "upload falsified, tampered or otherwise fake game data, or use modified clients to do so;",
        ),
        h.li.children(
          "impersonate another player, or upload a profile for an account you do not play;",
        ),
        h.li.children(
          "use the site, API or bot to harass, spam, dox or abuse other people;",
        ),
        h.li.children(
          "attempt to bypass rate limits, scrape at a volume that degrades the service, or otherwise disrupt or overload the infrastructure;",
        ),
        h.li.children(
          "attempt to gain unauthorised access to the service, its data, or its hosting accounts; or",
        ),
        h.li.children(
          "use RuneProfile to break Jagex's or Discord's rules, or any law that applies to you.",
        ),
      ),
      Paragraph(h).children(
        "The public API is provided for community projects and is subject to rate limits. Please cache responses and be considerate - it is paid for out of pocket.",
      ),
    ],
  },
  {
    id: "discord-bot",
    title: "The Discord bot",
    content: (h) => [
      Paragraph(h).children(
        "The Discord bot posts RuneProfile activity - level ups, valuable drops, quest completions, collection log items and similar - into the channels a server configures with the ",
        TextLink(h, AppRoute.DiscordBot.href()).children("/watch commands"),
        ".",
      ),
      List(h).children(
        h.li.children(
          "Only someone with permission to manage the server can invite the bot, and the bot only posts where it has been given access.",
        ),
        h.li.children(
          "Server moderators are responsible for how the bot is configured in their server, including which players and clans are watched and which channels receive messages.",
        ),
        h.li.children(
          "The bot only relays information that is already public on RuneProfile. It does not reveal anything a visitor could not see on the website.",
        ),
        h.li.children(
          "Removing the bot from your server, or removing its watches, stops the messages immediately.",
        ),
      ),
      Paragraph(h).children(
        "If a player does not want their activity relayed, deleting their RuneProfile stops it - there is nothing left for the bot to report. You can also ask in the Discord server for help.",
      ),
    ],
  },
  {
    id: "availability",
    title: "Availability and changes",
    content: (h) => [
      Paragraph(h).children(
        "RuneProfile is free and run as a hobby. It is provided on a best-effort basis: there is no uptime guarantee, no support commitment, and no promise that any given feature will keep working. Features may be added, changed or removed at any time, and the service may be taken offline permanently.",
      ),
      Paragraph(h).children(
        "You can support RuneProfile with a membership on Patreon. As thanks, members get cosmetic extras, such as a badge, a different look for their profile and a place at the top of our lists. They last while the membership is active and can change over time. A membership does not buy a service level or priority support, and everything else on RuneProfile stays free.",
      ),
      Paragraph(h).children(
        "Payments, cancellations and refunds go through Patreon, under Patreon's terms. One membership covers two RuneScape accounts of yours and one clan page. You can switch them for others.",
      ),
    ],
  },
  {
    id: "termination",
    title: "Suspension and removal",
    content: (h) =>
      Paragraph(h).children(
        "Profiles, clans, servers and API keys that break these terms may be removed, banned or blocked, with or without notice. This is mostly aimed at fake data, abuse and attacks on the service. If you think something was removed by mistake, get in touch in the Discord server.",
      ),
  },
  {
    id: "third-parties",
    title: "Third-party services",
    content: (h) => [
      Paragraph(h).children(
        "RuneProfile depends on services it does not control, and their own terms apply when you use them:",
      ),
      List(h).children(
        h.li.children(
          Strong(h).children("Jagex / Old School RuneScape"),
          " - the game the data comes from.",
        ),
        h.li.children(
          Strong(h).children("RuneLite"),
          " - the client the plugin runs in.",
        ),
        h.li.children(
          Strong(h).children("Discord"),
          " - where the bot delivers its messages.",
        ),
        h.li.children(
          Strong(h).children("Cloudflare, PlanetScale and Patreon"),
          " - hosting, database and memberships.",
        ),
      ),
    ],
  },
  {
    id: "disclaimer",
    title: "Disclaimer and liability",
    content: (h) => [
      Paragraph(h).children(
        'RuneProfile is provided "as is" and "as available", without warranties of any kind, whether express or implied, including fitness for a particular purpose and accuracy of the data shown. Game data can be incomplete, delayed or wrong, and should not be relied on for anything important.',
      ),
      Paragraph(h).children(
        "To the fullest extent permitted by law, RuneProfile and its maintainer are not liable for any loss or damage arising from your use of the website, API, plugin or Discord bot - including lost data, downtime, or anything that happens in a Discord server as a result of the bot's messages. Nothing in these terms limits rights you have under mandatory consumer law.",
      ),
    ],
  },
  {
    id: "changes",
    title: "Changes to these terms",
    content: (h) =>
      Paragraph(h).children(
        "These terms may be updated as RuneProfile changes. The date at the top of this page shows when they were last revised, and significant changes will be announced in the Discord server. Continuing to use RuneProfile after a change means you accept the updated terms.",
      ),
  },
  {
    id: "contact",
    title: "Contact",
    content: (h) =>
      Paragraph(h).children(
        "Questions about these terms, the bot, or anything else are welcome in the RuneProfile Discord server: ",
        TextLink(h, DISCORD_INVITE_URL).children(DISCORD_INVITE_URL),
        ".",
      ),
  },
];

export const TermsPage = articlePage({
  name: "TermsPage",
  title: "Terms of Service",
  intro:
    "The rules for using the RuneProfile website, public API, RuneLite plugin and Discord bot.",
  lastUpdated: "1 January 2027",
  head: legalHead({
    title: "Terms of Service",
    description:
      "The terms that apply to the RuneProfile website, public API, RuneLite plugin and Discord bot.",
  }),
  sections: SECTIONS,
});
