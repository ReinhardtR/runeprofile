import logo from "#assets/misc/logo.webp";
import type { Html } from "effect/ui/html";

import { BigLink, JoinDiscord } from "../components/big-link.ts";
import { PATREON_URL, newTab } from "../components/external-links.ts";
import { BotIcon, PatreonIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
import { containerClass } from "./container.ts";

const LINK =
  "font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

const INFORMATION = [
  { label: "Guide", href: AppRoute.Guide.href() },
  { label: "Discord Bot", href: AppRoute.DiscordBot.href() },
  { label: "Log Aliases", href: AppRoute.Aliases.href() },
  { label: "Supporter Looks", href: AppRoute.Customize.href() },
  { label: "Clan Page Looks", href: AppRoute.CustomizeClan.href() },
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
  h.div.class("flex flex-col items-start gap-2").children(
    h.h3
      .class("mb-1 text-xs font-semibold text-faint-foreground")
      .children(options.title),
    options.links.map(({ label, href }) =>
      h.a
        .key(href)
        .attrs(href.startsWith("/") ? { href } : { href, ...newTab })
        .class(LINK)
        .children(label),
    ),
  );

const Trademark = <M>(
  h: Html.H<M>,
  options: { readonly label: string; readonly href: string },
) =>
  h.a
    .attrs({ href: options.href, ...newTab })
    .class("underline underline-offset-4 hover:text-foreground")
    .children(options.label);

export const Footer = <M>(h: Html.H<M>) =>
  h.footer.class("relative z-50 border-t bg-background").children(
    h.div
      .class(
        containerClass,
        "grid grid-cols-2 gap-x-6 gap-y-8 pt-12 sm:grid-cols-3 lg:grid-cols-6",
      )
      .children(
        h.div
          .class("col-span-2 flex flex-col items-start sm:col-span-3")
          .children(
            h.a
              .attr("href", AppRoute.Home.href())
              .class("flex items-center gap-2")
              .children(
                h.img.class("rounded-control").attrs({
                  src: logo,
                  width: "40",
                  height: "40",
                  alt: "RuneProfile Logo",
                }),
                h.p.class("text-heading").children("RuneProfile"),
              ),
            h.a
              .attrs({
                href: AppRoute.Profile.href({ params: { username: "pgn" } }),
                ...newTab,
              })
              .class(LINK, "group mt-3 mb-5 hover:text-mark")
              .children(
                "Developed ",
                h.span
                  .class("hidden group-hover:inline")
                  .children("with ❤️ and xp waste "),
                "by pgn",
              ),
            h.div.class("flex flex-col gap-3").children(
              JoinDiscord(h),
              BigLink(h, {
                href: PATREON_URL,
                children: [
                  PatreonIcon(h).class("size-5"),
                  "Support on Patreon",
                ],
              }),
              BigLink(h, {
                href: AppRoute.DiscordBot.href(),
                children: [BotIcon(h).class("size-5"), "Discord Bot"],
              }),
            ),
          ),
        Column(h, { title: "Information", links: INFORMATION }),
        Column(h, { title: "GitHub", links: GITHUB }),
        Column(h, { title: "RuneScape", links: RUNESCAPE }),
      ),
    h.p.class("px-4 pt-12 pb-16 text-center text-muted-foreground").children(
      Trademark(h, {
        label: "Old School RuneScape",
        href: "https://oldschool.runescape.com/",
      }),
      " is a trademark of ",
      Trademark(h, {
        label: "Jagex Ltd.",
        href: "https://www.jagex.com/",
      }),
    ),
  );
