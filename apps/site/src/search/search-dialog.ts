import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete, Dialog } from "effect/ui/kit";

import type { ProfileSearchResult } from "@runeprofile/contract/site/profiles";

import { bestMatches } from "../components/best-matches.ts";
import { CloseIcon, LoaderIcon, SearchIcon } from "../components/icons.ts";
import { pickable, pickedName } from "../components/pickable.ts";
import { tryAgainFor } from "../components/try-again.ts";
import { AppRoute } from "../routes.ts";
import { BadgeImage, badgeSpace } from "../supporter/badge-image.ts";
import { StyledName } from "../supporter/styled-name.ts";
import { PlayerSearch, PlayerSearchMessage } from "./player-search.ts";
import { SearchPlayers } from "./search-players.ts";

const Message = UiSchema.TaggedEnum({
  RequestedClose: {},
  Settled: { open: Schema.Boolean },
  Typed: { query: Schema.String },
  Picked: { username: Schema.String },
});

const Result = <M>(h: Html.H<M>, { username, perks }: ProfileSearchResult) => [
  StyledName(h, { username, effect: perks?.nameEffect }),
  perks &&
    h.span
      .class(badgeSpace)
      .style({ width: "14px" })
      .children(BadgeImage(h, { badge: perks.badge, size: 14 })),
];

const TryAgain = tryAgainFor(SearchPlayers);

/** Finds a player from any page. */
export const SearchDialog = Html.component({
  name: "SearchDialog",
  model: Schema.Struct({
    query: Schema.String,
    /** Someone was picked, so the page changes. */
    hasPicked: Schema.Boolean,
  }),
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
    init: () => ({ query: "", hasPicked: false }),
    update: {
      RequestedClose: ($) =>
        $.send(PlayerSearch, PlayerSearchMessage.ClosedSearch()),
      Settled: ($, { open }) =>
        $.evolve({ hasPicked: false, ...(!open && { query: "" }) }),
      Typed: ($, { query }) => $.evolve({ query }),
      Picked: ($, { username }) =>
        $.evolve({ hasPicked: true })
          .send(PlayerSearch, PlayerSearchMessage.ClosedSearch())
          .run(
            Router.push(
              AppRoute,
              AppRoute.Profile({ params: { username } }),
            ).pipe(Command.asNoop),
          ),
    },
    view: (h, { query, hasPicked }) => {
      const { results } = h.queries;
      const players =
        query === ""
          ? []
          : bestMatches(
              Option.getOrElse(AsyncResult.value(results), () => []),
              ({ username }) => username,
              query,
            );
      const isSearching = query !== "" && results.waiting;

      return Dialog(h, {
        props: {
          open: h.reads.search.isOpen,
          // A full modal keeps blocking what password managers put on the
          // page. They undo that, and the page hangs (Effect bug 12478).
          modal: "trap-focus",
          // On the button that opened it, a second Enter would open it again.
          finalFocus: !hasPicked,
        },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => Message.RequestedClose(),
          Settled: ({ open }) => Message.Settled({ open }),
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
                  "holds-page fixed left-1/2 top-[12vh] flex max-h-[88dvh] w-full max-w-lg -translate-x-1/2 flex-col overflow-hidden border bg-popover text-popover-foreground shadow-lg duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 sm:rounded-lg",
                )
                .children(
                  Autocomplete(h, {
                    props: {
                      open: false,
                      inline: true,
                      value: query,
                      items: players.map(({ username }) => pickable(username)),
                      filter: "none",
                      autoHighlight: "always",
                      keepHighlight: true,
                    },
                    onEmit: {
                      RequestedOpen: () => undefined,
                      RequestedClose: () => undefined,
                      Updated: ({ value, reason }) =>
                        reason === "item-press"
                          ? Message.Picked({ username: pickedName(value) })
                          : Message.Typed({ query: value }),
                      Highlighted: () => undefined,
                      Settled: () => undefined,
                    },
                    view: (search) =>
                      h.div.class("flex min-h-0 flex-col").children(
                        h.div
                          .class("flex shrink-0 items-center border-b px-3")
                          .children(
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
                        search.empty(h.div).children(
                          query !== "" &&
                            h.div
                              .class(
                                "flex flex-col items-center gap-y-3 pb-8 pt-6 text-sm",
                              )
                              .children(
                                ...(isSearching
                                  ? ["Searching"]
                                  : AsyncResult.isFailure(results)
                                    ? [
                                        "Couldn't search for players.",
                                        TryAgain(h, {
                                          props: { isAsking: false },
                                        }),
                                      ]
                                    : ["No results found."]),
                              ),
                        ),
                        search
                          .list(h.div)
                          .attr("aria-label", "Players")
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
