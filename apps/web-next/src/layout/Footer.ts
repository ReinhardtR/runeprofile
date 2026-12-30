import logo from "#assets/misc/logo.png";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import {
  DISCORD_INVITE_URL,
  PATREON_URL,
  newTab,
} from "../components/external-links.ts";
import { BotIcon, DiscordIcon, PatreonIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";

const LINK = `${buttonClass({ variant: "link", size: "none" })} h-auto text-primary-foreground/80 hover:text-primary-foreground`;

const INFORMATION = [
  { label: "Guide", href: "/info/guide" },
  { label: "Discord Bot", href: "/info/discord-bot" },
  { label: "Log Aliases", href: "/info/alias" },
  { label: "Supporter Looks", href: "/customize" },
  { label: "Clan Page Looks", href: "/customize/clan" },
  { label: "Public API", href: "https://api.runeprofile.com/v1/docs" },
];

const GITHUB = [
  { label: "Web App", href: "https://github.com/ReinhardtR/runeprofile" },
  {
    label: "Plugin",
    href: "https://github.com/Reinhardtr/runeprofile-plugin",
  },
];

const RUNESCAPE = [
  { label: "RuneLite", href: "https://runelite.net/" },
  { label: "Old School", href: "https://oldschool.runescape.com/" },
  { label: "Jagex Ltd.", href: "https://www.jagex.com/" },
];

const Column = <M>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly links: ReadonlyArray<{
      readonly label: string;
      readonly href: string;
    }>;
  },
) =>
  h.div.class("col-span-1 flex flex-col items-start space-y-2").children(
    h.h3.class("mb-1 text-xs font-bold uppercase").children(options.title),
    options.links.map(({ label, href }) =>
      h.a
        .key(href)
        .attrs(href.startsWith("/") ? { href } : { href, ...newTab })
        .class(LINK)
        .children(label),
    ),
  );

const BigButton = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly href: string;
    readonly variant: "default" | "outline";
    readonly children: C;
  },
) =>
  h.a
    .attrs(
      options.href.startsWith("/")
        ? { href: options.href }
        : { href: options.href, ...newTab },
    )
    .class(
      buttonClass({ variant: options.variant, size: "lg" }),
      "mt-4 w-52 no-underline",
    )
    .children(options.children);

const Trademark = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly href: string },
) =>
  h.a
    .attrs({ href: options.href, ...newTab })
    .class(LINK)
    .children(
      h.span.class("underline underline-offset-4").children(options.label),
    );

export const Footer = <M>(h: Html.H<M>) =>
  h.footer
    .class("relative z-50 w-full border-t border-primary bg-background pt-3")
    .children(
      h.div
        .class(
          "min-h-64 container m-auto mx-auto grid grid-cols-2 gap-6 p-8 pb-8 pt-10 lg:grid-cols-6",
        )
        .children(
          h.div.class("col-span-2 flex flex-col items-start").children(
            h.a.attr("href", AppRoute.Home.href()).children(
              h.img.attrs({
                src: logo,
                width: "40",
                height: "40",
                alt: "RuneProfile Logo",
              }),
              h.p.class("text-xl font-bold").children("RuneProfile"),
            ),
            h.a
              .attrs({
                href: AppRoute.Profile.href({ params: { username: "pgn" } }),
                ...newTab,
              })
              .class(
                buttonClass({ variant: "link", size: "none" }),
                "group h-auto text-primary-foreground/80 hover:text-secondary-foreground",
              )
              .children(
                h.p.children(
                  "Developed ",
                  h.span
                    .class("hidden group-hover:inline")
                    .children("with ❤️ and xp waste "),
                  "by pgn",
                ),
              ),
            BigButton(h, {
              href: DISCORD_INVITE_URL,
              variant: "default",
              children: [
                DiscordIcon(h).class("mr-2 h-5 w-5"),
                "Join the Discord",
              ],
            }),
            BigButton(h, {
              href: PATREON_URL,
              variant: "outline",
              children: [
                PatreonIcon(h).class("mr-2 size-5 shrink-0"),
                "Support on Patreon",
              ],
            }).class("px-4"),
            BigButton(h, {
              href: "/info/discord-bot",
              variant: "outline",
              children: [BotIcon(h).class("mr-2 h-5 w-5"), "Discord Bot"],
            }),
          ),
          h.div.class(
            "hidden col-span-1 lg:flex flex-col items-start space-y-2",
          ),
          Column(h, { title: "Information", links: INFORMATION }),
          Column(h, { title: "GITHUB", links: GITHUB }),
          Column(h, { title: "RuneScape", links: RUNESCAPE }),
        ),
      h.p.class("col-span-6 mb-16 px-8 text-sm text-center").children(
        Trademark(h, {
          label: "Old School RuneScape",
          href: "https://oldschool.runescape.com/",
        }),
        h.span(" is a trademark of "),
        Trademark(h, {
          label: "Jagex Ltd.",
          href: "https://www.jagex.com/",
        }),
      ),
    );
