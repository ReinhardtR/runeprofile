import runeLiteLogo from "#assets/misc/runelite-logo.webp";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { SearchIcon } from "@runeprofile/ui/icons";

import { PATREON_URL, newTab } from "../components/external-links.ts";
import { BotIcon, PatreonIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";

/** The four main ways on from the front page. The first opens the search. */
export const HeroLinks = <M>(
  h: Html.H<M>,
  options: { readonly onSearch: M },
) => [
  h.button
    .attr("type", "button")
    .on("click", options.onSearch)
    .class(buttonClass({ variant: "primary" }))
    .children(SearchIcon(h).class("size-4"), "Search profiles"),
  h.a
    .attr("href", AppRoute.Guide.href())
    .class(buttonClass())
    .children(
      h.img.attrs({
        src: runeLiteLogo,
        alt: "RuneLite",
        width: "24",
        height: "24",
      }),
      "Plugin Guide",
    ),
  h.a
    .attr("href", AppRoute.DiscordBot.href())
    .class(buttonClass())
    .children(BotIcon(h).class("size-4"), "Discord Bot"),
  h.a
    .attrs({ href: PATREON_URL, ...newTab })
    .class(buttonClass())
    .children(PatreonIcon(h).class("size-4"), "Patreon"),
];
