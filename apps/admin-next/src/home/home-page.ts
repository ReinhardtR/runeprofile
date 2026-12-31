import { Schema } from "effect";
import { Head } from "effect/ui";
import { Html } from "effect/ui/html";

import { AppRoute } from "../routes.ts";

const CARDS = [
  {
    href: AppRoute.Accounts.href(),
    title: "Accounts",
    text: "Search accounts, change them, and see their activities and items.",
  },
  {
    href: AppRoute.Bans.href(),
    title: "Bans",
    text: "Who is banned, and which new profiles were refused.",
  },
  {
    href: AppRoute.ClanPages.href(),
    title: "Clan pages",
    text: "Logos, banners and links that clans sent in.",
  },
  {
    href: AppRoute.ApiKeys.href(),
    title: "API keys",
    text: "Make and manage keys for the public API.",
  },
  {
    href: AppRoute.Icons.href(),
    title: "Icons",
    text: "Look at the game's icons and download them.",
  },
  {
    href: AppRoute.Simulator.href(),
    title: "Discord simulator",
    text: "Post activities to a test channel to see how they look.",
  },
];

export const HomePage = Html.component({
  name: "HomePage",
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  head: () => [Head.title("Home")],
  view: (h) =>
    h.section
      .class("stack")
      .children(
        h.h1.class("title").children("RuneProfile admin"),
        h.div
          .class("grid grid-cols-3 gap-4")
          .children(
            CARDS.map(({ href, text, title }) =>
              h.a
                .key(title)
                .class("card")
                .attr("href", href)
                .children(h.strong(title), h.p.class("hint").children(text)),
            ),
          ),
      ),
});
