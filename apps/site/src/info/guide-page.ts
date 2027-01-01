import defaultClogPageImage from "#assets/guide/default-clog-page.webp";
import dropsTabImage from "#assets/guide/drops-tab.webp";
import installPluginImage from "#assets/guide/install-plugin.webp";
import logCommandImage from "#assets/guide/log-command.webp";
import profileExampleImage from "#assets/guide/profile-example.webp";
import profileTabImage from "#assets/guide/profile-tab.webp";
import updateModelImage from "#assets/guide/update-model.webp";
import updateProfileImage from "#assets/guide/update-profile.webp";

import { type ArticleSection, articlePage } from "../article/article-page.ts";
import {
  Callout,
  Code,
  Faq,
  Image,
  List,
  Paragraph,
  type Question,
  Steps,
  Subheading,
  TextLink,
} from "../article/article.ts";
import { JoinDiscord } from "../components/big-link.ts";
import {
  DISCORD_INVITE_URL,
  PATREON_URL,
} from "../components/external-links.ts";
import { canonical } from "../layout/head.ts";
import { AppRoute } from "../routes.ts";

const FAQ_ITEMS: ReadonlyArray<Question> = [
  {
    question: "Do I need to create my profile manually?",
    answer: (h) => [
      "No. The first time you log in with the plugin installed, your profile is created automatically. To include your collection log data, open your Collection Log and sync - see ",
      TextLink(h, "#updating-profile").children(
        "Creating & Updating Your Profile",
      ),
      ".",
    ],
  },
  {
    question: "How do I change or hide the Collection Log sync button?",
    answer: (h) => [
      "Use the ",
      Code(h).children("Sync button"),
      " setting (under the ",
      h.i.children("Other"),
      " section of the plugin settings). See ",
      TextLink(h, "#settings").children("Settings"),
      " for the three modes.",
    ],
  },
  {
    question: "A valuable drop is wrong or duplicated - how do I remove it?",
    answer: (h) => [
      "Open the ",
      h.b.children("Drops"),
      " tab in the plugin panel and delete it from the list. This is permanent and cannot be undone.",
    ],
  },
  {
    question:
      "I swapped username with another account, and now updating my profile fails?",
    answer: (h) => [
      "Update your profile on the account that originally had the username you swapped. If that isn't possible, ask for help on the ",
      TextLink(h, DISCORD_INVITE_URL).children("Discord"),
      ".",
    ],
  },
  {
    question: "What is the command for a specific collection log page?",
    answer: (h) => [
      "Every page name and alias is listed on the ",
      TextLink(h, AppRoute.Aliases.href()).children("Aliases"),
      " page. You can use the full name or any listed alias.",
    ],
  },
  {
    question: "Is there a public RuneProfile API?",
    answer: (h) => [
      "Yes - see the ",
      TextLink(h, "https://api.runeprofile.com/v1/docs").children("API docs"),
      ".",
    ],
  },
];

const SECTIONS: ReadonlyArray<ArticleSection> = [
  {
    id: "introduction",
    title: "Introduction",
    content: (h) => [
      Paragraph(h).children(
        "The RuneProfile plugin sends your in-game data - skills, quests, collection log and more - to ",
        TextLink(h, "https://runeprofile.com").children("runeprofile.com"),
        ", giving you a shareable page for your account. This guide covers installing the plugin and everything it can do.",
      ),
      Paragraph(h).children(
        "Run into a problem or have a question? Come say hi on Discord.",
      ),
      JoinDiscord(h).class("mt-4"),
    ],
  },
  {
    id: "installation",
    title: "Installation",
    content: (h) => [
      Paragraph(h).children(
        "Install RuneProfile straight from the RuneLite Plugin Hub:",
      ),
      Steps(h).children(
        h.li.children("Open your RuneLite client."),
        h.li.children(
          "Open the ",
          Code(h).children("Plugin Hub"),
          " (bottom of the plugin list).",
        ),
        h.li.children("Search for ", Code(h).children("RuneProfile"), "."),
        h.li.children("Click ", h.b.children("Install"), "."),
      ),
      Callout(h, {
        variant: "note",
        title: "Why the data warning?",
        children: [
          "RuneLite shows ",
          h.i.children(
            '"This plugin submits your player data and IP address to a server not controlled or verified by the RuneLite developers."',
          ),
          " This is required because the plugin talks to the RuneProfile server. It only ever receives the data needed to build your profile, and the ",
          TextLink(h, "https://github.com/ReinhardtR/runeprofile").children(
            "server code is fully open source",
          ),
          ".",
        ],
      }),
      Image(h, {
        src: installPluginImage,
        width: "1532",
        height: "956",
        alt: "Installing RuneProfile from the RuneLite Plugin Hub",
      }),
    ],
  },
  {
    id: "plugin-panel",
    title: "The Plugin Panel",
    content: (h) => [
      Paragraph(h).children(
        "Open the panel from the RuneProfile icon in the RuneLite sidebar. It has three tabs: ",
        h.b.children("Profile"),
        ", ",
        h.b.children("Drops"),
        " and ",
        h.b.children("Search"),
        ".",
      ),
      Subheading(h).children("Profile tab"),
      Paragraph(h).children(
        "Shows an account info card - username, account type, clan, and when your profile was created and last updated - with these actions below it:",
      ),
      List(h).children(
        h.li.children(
          h.b.children("Update Player Model"),
          " - uploads your current character model (see ",
          TextLink(h, "#update-model").children("Your Player Model"),
          ").",
        ),
        h.li.children(
          h.b.children("Open Profile"),
          " - opens your profile in your browser.",
        ),
        h.li.children(
          h.b.children("Customize Profile"),
          " - opens the page to change how your profile looks (see ",
          TextLink(h, "#customize-profile").children(
            "Customizing Your Profile",
          ),
          ").",
        ),
        h.li.children(
          h.b.children("Customize Clan"),
          " - opens the page to change how your clan's page looks (see ",
          TextLink(h, "#customize-clan").children(
            "Customizing Your Clan's Page",
          ),
          "). Only shows if you may change it.",
        ),
        h.li.children(
          h.b.children("Delete Profile"),
          " - permanently removes your RuneProfile.",
        ),
      ),
      Paragraph(h).children(
        "Before your profile exists, this tab instead shows a short guide with a ",
        h.b.children("Create Profile"),
        " button.",
      ),
      Image(h, {
        src: profileTabImage,
        width: "237",
        height: "308",
        alt: "The Profile tab of the RuneProfile plugin panel",
      }),
      Subheading(h).children("Drops tab"),
      Paragraph(h).children(
        "Lists the valuable drops shown on your profile and lets you remove ones that were tracked incorrectly - see ",
        TextLink(h, "#valuable-drops").children("Valuable Drops"),
        ".",
      ),
    ],
  },
  {
    id: "updating-profile",
    title: "Creating & Updating Your Profile",
    content: (h) => [
      Callout(h, {
        variant: "tip",
        title: "Your profile is created automatically",
        children:
          "The first time you log in with the plugin installed, RuneProfile creates your profile for you - no buttons to press. A chat message confirms it and explains how to include your collection log data.",
      }),
      Paragraph(h).children(
        "Creating and updating your profile work the same way. With ",
        h.b.children("Auto Sync"),
        " enabled (the default), the plugin updates your profile every 60 minutes automatically.",
      ),
      Callout(h, {
        variant: "note",
        children:
          "New collection log items and duplicates are picked up as you play. Opening your Collection Log reads every count exactly, so open it now and then to keep everything right.",
      }),
      Subheading(h).children("Updating manually"),
      Paragraph(h).children(
        "Don't want to wait for Auto Sync? Update on demand:",
      ),
      Steps(h).children(
        h.li.children("Open your Collection Log."),
        h.li.children(
          "Click the ",
          h.b.children("RuneProfile"),
          " button in the top-left of the window.",
        ),
      ),
      Paragraph(h)
        .class("text-sm leading-5! italic")
        .children(
          "The button lives inside the Collection Log window so the plugin can read its data as you sync.",
        ),
      Image(h, {
        src: updateProfileImage,
        width: "932",
        height: "680",
        alt: "The RuneProfile sync button in the Collection Log window",
      }),
      Subheading(h).children("Collection log updates as you play"),
      List(h).children(
        h.li.children(
          h.b.children("New items"),
          " - your profile updates the moment the game adds an item to your Collection Log.",
        ),
        h.li.children(
          h.b.children("Duplicates"),
          " - when you get a duplicate, the item's count goes up within a few minutes. Counts stop where the game stops counting, and items the log only counts once stay at one.",
        ),
      ),
    ],
  },
  {
    id: "update-model",
    title: "Your Player Model",
    content: (h) => [
      Paragraph(h).children(
        "Your profile shows a 3D model of your character. To set or refresh it:",
      ),
      Steps(h).children(
        h.li.children(
          "Open the RuneProfile panel's ",
          h.b.children("Profile"),
          " tab.",
        ),
        h.li.children("Click ", h.b.children("Update Player Model"), "."),
      ),
      Paragraph(h).children(
        "If a pet is following you, it will appear alongside you on your profile.",
      ),
      Image(h, {
        src: updateModelImage,
        width: "1532",
        height: "956",
        alt: "Updating your player model from the plugin panel",
      }),
    ],
  },
  {
    id: "viewing-profile",
    title: "Viewing Your Profile",
    content: (h) => [
      Paragraph(h).children(
        "Once you've synced for the first time, your profile is live at ",
        Code(h).children("runeprofile.com/<your-username>"),
        ".",
      ),
      Paragraph(h).children(
        "You can jump straight there with the ",
        h.b.children("Open Profile"),
        " button on the panel's Profile tab.",
      ),
      Image(h, {
        src: profileExampleImage,
        width: "987",
        height: "766",
        alt: "An example RuneProfile profile page",
      }),
    ],
  },
  {
    id: "customize-profile",
    title: "Customizing Your Profile",
    content: (h) => [
      Paragraph(h).children(
        "Supporters on ",
        TextLink(h, PATREON_URL).children("Patreon"),
        " can give their profile a backdrop, a name effect and a panel theme, and get a badge next to their name. Anyone can ",
        TextLink(h, AppRoute.Customize.href()).children("try the looks out"),
        " first.",
      ),
      Steps(h).children(
        h.li.children(
          "Log in to the game, and open the RuneProfile panel's ",
          h.b.children("Profile"),
          " tab.",
        ),
        h.li.children(
          "Click ",
          h.b.children("Customize Profile"),
          ". Your browser opens, logged in to your profile.",
        ),
        h.li.children(
          "Click ",
          h.b.children("Connect Patreon"),
          ". You only do this once per account.",
        ),
        h.li.children("Pick a look and click ", h.b.children("Save look"), "."),
      ),
      Subheading(h).children("Using it on a second account"),
      Paragraph(h).children(
        "One membership covers two of your accounts, each with its own look. Follow the same steps while logged in to the other account, and connect the same Patreon. If you connect a third one, you choose which account it replaces.",
      ),
      Callout(h, {
        variant: "note",
        children:
          "The button opens a personal link that works once and only for a few minutes. Don't share it. If it has expired, click the button again.",
      }),
    ],
  },
  {
    id: "customize-clan",
    title: "Customizing Your Clan's Page",
    content: (h) => [
      Paragraph(h).children(
        "With the Clan Supporter tier on ",
        TextLink(h, PATREON_URL).children("Patreon"),
        ", the owner of a clan can add a logo, a banner and links to its page. Anyone can ",
        TextLink(h, AppRoute.CustomizeClan.href()).children("try it out"),
        " first.",
      ),
      Steps(h).children(
        h.li.children(
          "Log in to the game as the clan's owner, and open the RuneProfile panel's ",
          h.b.children("Profile"),
          " tab.",
        ),
        h.li.children("Click ", h.b.children("Customize Clan"), "."),
        h.li.children(
          "Connect your Patreon, if you haven't on this account yet.",
        ),
        h.li.children(
          "Add your pictures and links, and click ",
          h.b.children("Send in for approval"),
          ".",
        ),
      ),
      Paragraph(h).children(
        "We check each clan once before its page shows. After that, changes show right away. One membership covers one clan page.",
      ),
      Callout(h, {
        variant: "tip",
        title: "Don't see the button?",
        children: [
          "It only shows for the clan's owner. If you just became the owner, update your profile, then log out and in again. If you look after the page for your clan without owning it, ask us for permission on ",
          TextLink(h, DISCORD_INVITE_URL).children("Discord"),
          ".",
        ],
      }),
    ],
  },
  {
    id: "valuable-drops",
    title: "Valuable Drops",
    content: (h) => [
      Paragraph(h).children(
        "Your profile can showcase your valuable drops in the ",
        h.b.children("Latest Activities"),
        " feed. RuneProfile automatically records any drop worth over 1,000,000 gp, including raid, Barrows and clue rewards. Loot from a wilderness loot key is not your own drop, so it isn't recorded.",
      ),
      Callout(h, {
        variant: "note",
        children: [
          "A few rewards, such as caskets and Herbiboar, are only seen through the ",
          h.b.children("Loot Tracker"),
          " plugin (enabled by default in RuneLite). Keep it enabled to have those recorded too.",
        ],
      }),
      Subheading(h).children("Managing your drops"),
      Paragraph(h).children(
        "The ",
        h.b.children("Drops"),
        " tab in the plugin panel lists your most recent valuable drops with the item icon, name, value and date. Use it to remove a drop that was tracked incorrectly or shows up as a duplicate.",
      ),
      Callout(h, {
        variant: "warning",
        children: "Deleting a drop is permanent and cannot be undone.",
      }),
      Image(h, {
        src: dropsTabImage,
        width: "235",
        height: "395",
        alt: "The Drops tab listing recent valuable drops",
      }),
    ],
  },
  {
    id: "log-command",
    title: "!log command",
    content: (h) => [
      Paragraph(h).children(
        "The plugin adds a chat command: ",
        Code(h).children("!log <collection-log-page>"),
        ". It posts your obtained items for that page in chat, visible to anyone else running the RuneProfile plugin.",
      ),
      Paragraph(h).children(
        "Page aliases work too - e.g. ",
        Code(h).children("!log cox"),
        ". See the full list on the ",
        TextLink(h, AppRoute.Aliases.href()).children("Aliases"),
        " page.",
      ),
      Image(h, {
        src: logCommandImage,
        width: "1532",
        height: "956",
        alt: "Using the !log chat command",
      }),
    ],
  },
  {
    id: "default-clog-page",
    title: "Default Collection Log Page",
    content: (h) => [
      Paragraph(h).children(
        "Want a specific collection log page shown first when someone opens your profile? Right-click that page in your Collection Log and set it as the default.",
      ),
      Image(h, {
        src: defaultClogPageImage,
        width: "1049",
        height: "724",
        alt: "Setting a default collection log page",
      }),
    ],
  },
  {
    id: "settings",
    title: "Settings",
    content: (h) => [
      Paragraph(h).children(
        "Configure the plugin from its settings panel in RuneLite. A few options worth knowing:",
      ),
      Subheading(h).children("Sync button"),
      Paragraph(h).children(
        "Controls how the sync button appears in the Collection Log (under the ",
        h.i.children("Other"),
        " section):",
      ),
      List(h).children(
        h.li.children(
          Code(h).children("Left-click"),
          " (default) - replaces the Search button with the RuneProfile button; Search moves to a right-click option.",
        ),
        h.li.children(
          Code(h).children("Right-click"),
          " - keeps the normal Search button and adds a ",
          Code(h).children("Sync RuneProfile"),
          " right-click option.",
        ),
        h.li.children(
          Code(h).children("Disabled"),
          " - hides the sync button entirely.",
        ),
      ),
      Subheading(h).children("Auto Sync"),
      Paragraph(h).children(
        "Enabled by default; keeps your profile updated every 60 minutes. Disable it if you'd rather update only manually.",
      ),
    ],
  },
  {
    id: "faq",
    title: "FAQ",
    content: (h) => Faq(h, FAQ_ITEMS),
  },
];

export const GuidePage = articlePage({
  name: "GuidePage",
  title: "Guide",
  intro:
    "Install the RuneProfile plugin, share your account, and get the most out of every feature.",
  head: [canonical(AppRoute.Guide.href())],
  sections: SECTIONS,
});
