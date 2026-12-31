import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { MenuButton } from "@runeprofile/ui/menu-button";

import logo from "../../../site/src/assets/misc/logo.webp";
import { AppRoute } from "../routes.ts";
import { Search } from "../search/search.ts";
import { WaitingCount } from "./waiting-count.ts";

const Tool = Schema.Literals(["ApiKeys", "Icons", "Models", "DiscordPreview"]);

const TOOLS: Record<typeof Tool.Type, string> = {
  ApiKeys: "API keys",
  Icons: "Icons",
  Models: "Look at a model file",
  DiscordPreview: "Discord preview",
};

const Message = UiSchema.TaggedEnum({ PickedTool: { tool: Tool } });

const isTool = Schema.is(Tool);

const linkClass =
  "flex items-center gap-2 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground";

/** On every page: where you are, and the way to anything else. */
export const TopBar = Html.component({
  name: "TopBar",
  props: Schema.Struct({
    route: AppRoute,
    handledItems: Schema.Array(Schema.String),
  }),
  model: Schema.Null,
  message: Message,
}).make({
  init: () => null,
  update: {
    PickedTool: ($, { tool }) =>
      $.run(Router.push(AppRoute, AppRoute[tool]()).pipe(Command.asNoop)),
  },
  view: (h) => {
    const { handledItems, route } = h.props;
    const isAboutPlayers = ["Players", "Player", "Clan"].includes(route._tag);
    return h.header
      .class(
        "sticky top-0 z-10 flex h-13 items-center gap-3 border-b bg-background px-6 sm:gap-4",
      )
      .children(
        h.a
          .class("flex shrink-0 items-center gap-2")
          .attrs({ href: AppRoute.Waiting.href(), "aria-label": "RuneProfile" })
          .children(
            h.img.class("size-6.5 rounded-tag").attrs({ src: logo, alt: "" }),
            h.strong
              .class("text-logo font-extrabold uppercase max-sm:hidden")
              .children(
                h.span.class("block text-link").children("Rune"),
                h.span.class("block text-mark").children("Profile"),
              ),
          ),
        h.nav
          .class("flex items-center gap-3 sm:gap-4")
          .attr("aria-label", "Pages")
          .children(
            h.a
              .class(linkClass)
              .attrs({
                href: AppRoute.Waiting.href(),
                "aria-current": route._tag === "Waiting" ? "page" : undefined,
              })
              .children(
                "Waiting",
                WaitingCount(h, { key: "count", props: { handledItems } }),
              ),
            h.a
              .class(linkClass)
              .attrs({
                href: AppRoute.Players.href(),
                "aria-current": isAboutPlayers ? "page" : undefined,
              })
              .children("Players"),
            // The button has room around its label, unlike the links.
            h.div.class("-ml-2").children(
              MenuButton(h, {
                key: "tools",
                props: {
                  label: "Tools",
                  items: Tool.literals.map((value) => ({
                    value,
                    label: TOOLS[value],
                  })),
                },
                onEmit: {
                  Picked: ({ value }) =>
                    isTool(value)
                      ? Message.PickedTool({ tool: value })
                      : undefined,
                },
              }),
            ),
          ),
        h.div.class("ml-auto").children(Search(h, { key: "search" })),
      );
  },
});
