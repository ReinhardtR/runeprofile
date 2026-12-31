import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Autocomplete, Dialog } from "effect/ui/kit";

import type { ProfileSearchResult } from "@runeprofile/contract/site/profiles";
import { BadgeImage, badgeSpace } from "@runeprofile/ui/badge-image";
import {
  CloseIcon,
  LoaderIcon,
  SearchIcon,
  UserIcon,
} from "@runeprofile/ui/icons";
import { backdropClass } from "@runeprofile/ui/layers";
import { Loading, NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { optionClass } from "@runeprofile/ui/options";
import { StyledName } from "@runeprofile/ui/styled-name";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { bestMatches } from "../components/best-matches.ts";
import { pickable, pickedName } from "../components/pickable.ts";
import { AppRoute } from "../routes.ts";
import { closeClass, searchClass } from "./look.ts";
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
              dialog.backdrop(h.div)?.class(backdropClass),
              dialog
                .popup(h.div)
                .attr("aria-label", "Search for a player")
                .class(searchClass, "holds-page max-h-[88dvh]")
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
                          .class(
                            "flex shrink-0 items-center gap-2 border-b pr-12 pl-4",
                          )
                          .children(
                            (isSearching
                              ? LoaderIcon(h).class("animate-spin")
                              : SearchIcon(h)
                            ).class("size-4 shrink-0 text-muted-foreground"),
                            search
                              .input(h.input)
                              .attrs({
                                placeholder: "Search by username...",
                                "aria-label": "Username",
                              })
                              .class(
                                "h-12 w-full bg-transparent text-base outline-none placeholder:text-faint-foreground md:text-sm",
                              ),
                          ),
                        search.empty(h.div).children(
                          query !== "" &&
                            (isSearching
                              ? Loading(h, "Searching…")
                              : AsyncResult.isFailure(results)
                                ? NotLoaded(
                                    h,
                                    "Couldn't search for players",
                                    TryAgain(h, { props: { isAsking: false } }),
                                  )
                                : Nothing(h, "No player found", {
                                    icon: UserIcon,
                                    hint: "Players show up once they use our plugin.",
                                  })),
                        ),
                        search
                          .list(h.div)
                          .attr("aria-label", "Players")
                          .class(
                            "max-h-112 overflow-y-auto",
                            players.length > 0 && "p-1.5",
                          )
                          .children(
                            players.map((player) =>
                              search
                                .item({
                                  element: h.div,
                                  value: player.username,
                                })
                                .class(
                                  optionClass,
                                  "name-effect-flat max-md:min-h-11",
                                )
                                .children(Result(h, player)),
                            ),
                          ),
                      ),
                  }),
                  dialog
                    .close(h.button)
                    .attrs({ type: "button", "aria-label": "Close" })
                    .class(closeClass)
                    .children(CloseIcon(h).class("size-4")),
                ),
            ),
          ),
      });
    },
  })
  .pipe(Component.provide(SearchPlayers.layer));
