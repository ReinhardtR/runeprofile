import logo from "#assets/misc/logo.webp";
import { Effect, Schema, Stream } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { buttonClass } from "../components/button.ts";
import { DISCORD_INVITE_URL, newTab } from "../components/external-links.ts";
import { BotIcon, DiscordIcon, SearchIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
import { PlayerSearch, PlayerSearchMessage } from "../search/player-search.ts";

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

const ICON_LINK = `${buttonClass({ variant: "ghost", size: "none" })} h-9 w-9 py-2`;

/** On every page but the front page and a profile, which have their own. */
export const Header = Html.component({
  name: "Header",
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
        "sticky top-0 z-50 w-full border-b px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60",
        isAtTop
          ? "border-transparent bg-transparent"
          : "border-primary bg-background bg-opacity-80",
      )
      .onMount(
        Mount.map(WatchScroll(), (isAtTop) => Message.Scrolled({ isAtTop })),
      )
      .children(
        h.div.class("mx-auto flex h-16 max-w-screen-2xl items-center").children(
          h.div.class("mr-4 flex").children(
            h.a
              .attr("href", AppRoute.Home.href())
              .class("mr-6 flex items-center space-x-2")
              .children(
                h.img
                  .attrs({ src: logo, alt: "Logo", width: "42", height: "42" })
                  .class("drop-shadow"),
                h.p
                  .class(
                    "hidden flex-col text-lg font-black leading-none tracking-wide drop-shadow sm:flex",
                  )
                  .children(
                    h.span.class("text-primary").children("RUNE"),
                    h.span
                      .class("text-secondary-foreground")
                      .children("PROFILE"),
                  ),
              ),
          ),
          h.div
            .class(
              "flex flex-1 items-center justify-between space-x-2 md:justify-end",
            )
            .children(
              h.div.class("w-full flex-1 md:w-auto md:flex-none").children(
                h.button
                  .attr("type", "button")
                  .on("click", Message.PressedSearch())
                  .class(
                    buttonClass({ variant: "none", size: "none" }),
                    "relative h-8 w-full justify-start rounded-[0.5rem]! border border-input bg-background py-2 pl-2 pr-4 text-sm font-normal text-muted-foreground shadow-none hover:bg-accent hover:text-accent-foreground sm:pr-12 md:w-40 lg:w-64",
                  )
                  .children(
                    SearchIcon(h).class("mr-1 h-4 w-4"),
                    h.span
                      .class("hidden lg:inline-flex")
                      .children("Search by username..."),
                    h.span.class("inline-flex lg:hidden").children("Search..."),
                    h.kbd
                      .class(
                        "pointer-events-none absolute right-[0.3rem] top-[0.3rem] hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 sm:flex",
                      )
                      .children(
                        h.span.class("text-sm").children("⌘"),
                        h.span("K"),
                      ),
                  ),
              ),
              h.nav.class("flex items-center").children(
                h.a
                  .attrs({
                    href: AppRoute.DiscordBot.href(),
                    title: "Discord Bot",
                  })
                  .children(
                    h.div
                      .class(ICON_LINK)
                      .children(
                        BotIcon(h).class("h-4 w-4"),
                        h.span.class("sr-only").children("Discord Bot"),
                      ),
                  ),
                h.a
                  .attrs({ href: DISCORD_INVITE_URL, ...newTab })
                  .children(
                    h.div
                      .class(ICON_LINK)
                      .children(
                        DiscordIcon(h).class("h-4 w-4 fill-current"),
                        h.span.class("sr-only").children("Discord"),
                      ),
                  ),
              ),
            ),
        ),
      ),
});
