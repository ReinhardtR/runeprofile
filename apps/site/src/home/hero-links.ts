import runeLiteLogo from "#assets/misc/runelite-logo.webp";
import type { Html } from "effect/ui/html";

import { PATREON_URL, newTab } from "../components/external-links.ts";
import { BotIcon, PatreonIcon, SearchIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";

/** The four big buttons of the front page. The first opens the search. */
export const HeroLinks = <M>(
  h: Html.H<M>,
  options: { readonly class: string; readonly onSearch: M },
) => {
  const link = `${options.class} flex h-12 items-center justify-center gap-x-2 border bg-black/75 px-4 py-1.5 font-medium shadow`;
  return [
    h.button
      .attr("type", "button")
      .on("click", options.onSearch)
      .class(link, "cursor-pointer whitespace-nowrap border-primary")
      .children(SearchIcon(h).class("mr-1 size-5"), h.span("Search profiles")),
    h.a
      .attr("href", AppRoute.Guide.href())
      .class(link, "border-secondary-foreground")
      .children(
        h.img.attrs({
          src: runeLiteLogo,
          alt: "RuneLite",
          width: "32",
          height: "32",
        }),
        h.span("Plugin Guide"),
      ),
    h.a
      .attr("href", AppRoute.DiscordBot.href())
      .class(link, "border-secondary-foreground")
      .children(BotIcon(h).class("size-5"), h.span("Discord Bot")),
    h.a
      .attrs({ href: PATREON_URL, ...newTab })
      .class(link, "border-secondary-foreground")
      .children(PatreonIcon(h).class("size-5"), h.span("Patreon")),
  ];
};
