import { Effect, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";

import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { BotIcon, DiscordIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
import { PlayerSearch, PlayerSearchMessage } from "../search/player-search.ts";
import { containerClass } from "./container.ts";
import { Logo } from "./logo.ts";

const TOP_HEIGHT = 20;

const Message = UiSchema.TaggedEnum({
  Scrolled: { isAtTop: Schema.Boolean },
  PressedSearch: {},
});

const WatchScroll = Mount.makeStream("WatchScroll", {}, () =>
  Stream.fromEventListener(window, "scroll", { passive: true }).pipe(
    Stream.map(() => undefined),
    // Not while the page starts, as it makes the browser lay it all out.
    Stream.merge(Stream.fromEffect(Effect.yieldNow)),
    Stream.map(() => window.scrollY < TOP_HEIGHT),
    Stream.changes,
  ),
);

const ICON_LINK = buttonClass({ variant: "ghost", size: "icon" });

/** On every page but the front page and a profile, which have their own. */
export const Header = Html.component({
  name: "Header",
  props: Schema.Struct({
    /** The page to search on has a field of its own. */
    hasSearch: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({ isAtTop: Schema.Boolean }),
  message: Message,
  reads: { search: PlayerSearch },
  restore: false,
}).make({
  init: () => ({ isAtTop: true }),
  update: {
    Scrolled: (_, { isAtTop }) => ({ isAtTop }),
    PressedSearch: ($) =>
      $.send(PlayerSearch, PlayerSearchMessage.OpenedSearch()),
  },
  view: (h, { isAtTop }) =>
    h.header
      .class(
        "sticky top-0 z-50 border-b",
        isAtTop
          ? "border-transparent"
          : "bg-background/90 supports-[backdrop-filter]:bg-background/70 supports-[backdrop-filter]:backdrop-blur",
      )
      .onMount(
        Mount.map(WatchScroll(), (isAtTop) => Message.Scrolled({ isAtTop })),
      )
      .children(
        h.div.class(containerClass, "flex h-16 items-center gap-2").children(
          Logo(h, { isShortOnPhones: true }),
          h.a
            .attr("href", AppRoute.SearchClans.href())
            .class(buttonClass({ variant: "ghost" }), "md:mr-auto md:ml-4")
            .children("Clans"),
          h.div
            .class("flex min-w-0 flex-1 items-center justify-end md:flex-none")
            .children(
              h.props.hasSearch !== false &&
                h.button
                  .attr("type", "button")
                  .on("click", Message.PressedSearch())
                  .class(
                    inputClass,
                    "mr-2 flex items-center gap-2 text-muted-foreground md:w-62",
                  )
                  .children(
                    SearchIcon(h).class("size-4 shrink-0"),
                    h.span
                      .class("max-lg:hidden")
                      .children("Search by username..."),
                    h.span.class("lg:hidden").children("Search..."),
                    h.kbd
                      .class(
                        "ml-auto rounded-tag border border-border-strong px-1.5 font-sans text-xs font-semibold max-sm:hidden",
                      )
                      .children("⌘K"),
                  ),
              h.a
                .attrs({
                  href: AppRoute.DiscordBot.href(),
                  title: "Discord Bot",
                })
                .class(ICON_LINK)
                .children(
                  BotIcon(h).class("size-4"),
                  h.span.class("sr-only").children("Discord Bot"),
                ),
              h.a
                .attrs({ href: DISCORD_INVITE_URL, ...newTab })
                .class(ICON_LINK)
                .children(
                  DiscordIcon(h).class("size-4 fill-current"),
                  h.span.class("sr-only").children("Discord"),
                ),
            ),
        ),
      ),
});
