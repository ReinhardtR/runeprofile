import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Autocomplete, Dialog } from "effect/ui/kit";

import type { Found } from "@runeprofile/contract/site/profiles";

import { CloseIcon, LoaderIcon, SearchIcon } from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
import { BadgeImage, badgeSpace } from "../supporter/badge-image.ts";
import { StyledName } from "../supporter/styled-name.ts";
import { PlayerSearch, PlayerSearchMessage } from "./player-search.ts";
import { SearchPlayers } from "./search-players.ts";

const Message = UiSchema.TaggedEnum({
  PressedShortcut: {},
  RequestedClose: {},
  Typed: { query: Schema.String },
  Picked: { username: Schema.String },
});

const Result = <M>(h: Html.H<M>, { username, perks }: Found) => [
  StyledName(h, { username, effect: perks?.nameEffect }),
  perks &&
    h.span
      .class(badgeSpace)
      .style({ width: "14px" })
      .children(BadgeImage(h, { badge: perks.badge, size: 14 })),
];

/** Finds a player from any page, with the search buttons or Ctrl+K. */
export const SearchDialog = Html.component({
  name: "SearchDialog",
  model: Schema.Struct({ query: Schema.String }),
  message: Message,
  reads: { search: PlayerSearch },
  queries: {
    results: {
      query: SearchPlayers,
      debounce: "300 millis",
      args: ({ model }) =>
        model.query === "" ? undefined : { query: { q: model.query } },
    },
  },
  restore: false,
})
  .make({
    init: () => ({ query: "" }),
    update: {
      PressedShortcut: ($) =>
        $.set({ query: "" }).send(
          PlayerSearch,
          PlayerSearchMessage.ToggledSearch(),
        ),
      RequestedClose: ($) =>
        $.set({ query: "" }).send(
          PlayerSearch,
          PlayerSearchMessage.ClosedSearch(),
        ),
      Typed: (_, { query }) => ({ query }),
      Picked: ($, { username }) =>
        $.set({ query: "" })
          .send(PlayerSearch, PlayerSearchMessage.ClosedSearch())
          .run(
            Router.push(
              AppRoute,
              AppRoute.Profile({ params: { username } }),
            ).pipe(Command.asNoop),
          ),
    },
    subscriptions: () => [
      HtmlSubscription.shortcuts([
        {
          key: "k",
          mod: true,
          whileTyping: true,
          whileModal: true,
          message: Message.PressedShortcut(),
        },
      ]),
    ],
    view: (h, { query }) => {
      const { results } = h.queries;
      const players =
        query === ""
          ? []
          : Option.getOrElse(AsyncResult.value(results), () => []);
      const isSearching = query !== "" && results.waiting;

      return Dialog(h, {
        props: { open: h.reads.search.isOpen },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => Message.RequestedClose(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div.class("contents").children(
            dialog.portal(h.div)?.children(
              dialog
                .backdrop(h.div)
                ?.class(
                  "fixed inset-0 bg-black/80 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
                ),
              dialog
                .popup(h.div)
                .attr("aria-label", "Search for a player")
                .class(
                  "fixed left-1/2 top-1/2 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-hidden border bg-popover text-popover-foreground shadow-lg duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 sm:rounded-lg",
                )
                .children(
                  Autocomplete(h, {
                    props: {
                      open: false,
                      inline: true,
                      value: query,
                      items: players.map(({ username }) => ({
                        value: username,
                        label: username,
                      })),
                      filter: "none",
                      autoHighlight: "always",
                    },
                    onEmit: {
                      RequestedOpen: () => undefined,
                      RequestedClose: () => undefined,
                      Updated: ({ value, reason }) =>
                        reason === "item-press"
                          ? Message.Picked({ username: value })
                          : Message.Typed({ query: value }),
                      Highlighted: () => undefined,
                      Settled: () => undefined,
                    },
                    view: (search) =>
                      h.div.children(
                        h.div.class("flex items-center border-b px-3").children(
                          (isSearching
                            ? LoaderIcon(h).class("animate-spin")
                            : SearchIcon(h)
                          ).class("mr-2 size-5 shrink-0 opacity-50"),
                          search
                            .input(h.input)
                            .attrs({
                              placeholder: "Search by username...",
                              "aria-label": "Username",
                            })
                            .class(
                              "flex h-12 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground",
                            ),
                        ),
                        search
                          .empty(h.div)
                          .children(
                            h.p
                              .class("py-6 text-center text-sm")
                              .children(
                                isSearching ? "Searching" : "No results found.",
                              ),
                          ),
                        search
                          .list(h.div)
                          .class(
                            "max-h-[300px] overflow-y-auto overflow-x-hidden",
                          )
                          .children(
                            players.map((player) =>
                              search
                                .item({
                                  element: h.div,
                                  value: player.username,
                                })
                                .class(
                                  "name-effect-flat relative mx-2 flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-3 text-sm outline-none first:mt-1 last:mb-1 data-highlighted:bg-accent data-highlighted:text-accent-foreground",
                                )
                                .children(Result(h, player)),
                            ),
                          ),
                      ),
                  }),
                  dialog
                    .close(h.button)
                    .attrs({ type: "button", "aria-label": "Close" })
                    .class(
                      "absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100",
                    )
                    .children(CloseIcon(h).class("size-4")),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(SearchPlayers.layer));
