import { Schema } from "effect";
import { Command, Router, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import { Autocomplete, Dialog } from "effect/ui/kit";

import { LoaderIcon, SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";
import { backdropClass } from "@runeprofile/ui/layers";
import { optionClass } from "@runeprofile/ui/options";
import { PlayerName } from "@runeprofile/ui/player-name";

import { SearchAccounts } from "../accounts/queries.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import { SearchClans } from "../clans/queries.ts";
import { problemOf } from "../components/loaded.ts";
import { PlayerFace } from "../components/player-face.ts";
import { AppRoute } from "../routes.ts";
import { type Result, resultsFor } from "./search-results.ts";

const Message = UiSchema.TaggedEnum({
  Toggled: {},
  RequestedClose: {},
  Typed: { term: Schema.String },
  Picked: { route: AppRoute },
});

/**
 * An `Autocomplete` says nothing when the picked label is already typed. Nobody
 * can type a line break, so these always differ.
 */
const labelOf = ({ key }: Result) => `${key}\n`;

const ResultText = <M>(h: Html.H<M>, { detail, player, text }: Result) => [
  player === undefined
    ? h.span.key("text").children(text)
    : h.span
        .key("player")
        .class("flex min-w-0 items-center gap-2")
        .children(
          PlayerFace(h, player, "small"),
          PlayerName(h, { ...player, username: text }),
        ),
  detail !== null &&
    h.span
      .key("detail")
      .class("ml-auto text-muted-foreground")
      .children(detail),
];

const FIND = "Find a player, clan, page or account ID";

/** Goes to any player, clan or page, from anywhere. */
export const Search = Html.component({
  name: "Search",
  model: Schema.Struct({ isOpen: Schema.Boolean, term: Schema.String }),
  message: Message,
  queries: {
    accounts: {
      query: SearchAccounts,
      debounce: "200 millis",
      args: ({ model }) => {
        const term = model.term.trim();
        return term === "" ? undefined : { payload: { term } };
      },
    },
    clans: {
      query: SearchClans,
      debounce: "200 millis",
      args: ({ model }) => {
        const term = model.term.trim();
        return term === "" ? undefined : { payload: { term } };
      },
    },
    bans: {
      query: ListBans,
      args: ({ model }) => (model.isOpen ? {} : undefined),
    },
    refused: {
      query: ListRefusedProfiles,
      args: ({ model }) => (model.isOpen ? {} : undefined),
    },
  },
  restore: false,
}).make({
  init: () => ({ isOpen: false, term: "" }),
  update: {
    Toggled: ($) => ({ isOpen: !$.model.isOpen, term: "" }),
    RequestedClose: () => ({ isOpen: false, term: "" }),
    Typed: ($, { term }) => $.evolve({ term }),
    Picked: ($, { route }) =>
      $.set({ isOpen: false, term: "" }).run(
        Router.push(AppRoute, route).pipe(Command.asNoop),
      ),
  },
  subscriptions: () => [
    HtmlSubscription.shortcuts([
      {
        key: "k",
        mod: true,
        whileTyping: true,
        whileModal: true,
        message: Message.Toggled(),
      },
    ]),
  ],
  view: (h, { isOpen, term }) => {
    const { accounts, clans } = h.queries;
    const results = resultsFor(term, h.queries);
    const isSearching =
      term.trim() !== "" && (accounts.waiting || clans.waiting);
    const byKey = new Map(results.map((result) => [result.key, result]));
    const problem = problemOf(accounts) ?? problemOf(clans);
    return h.div.children(
      h.button
        .class(
          inputClass,
          "flex w-64 items-center gap-2 text-faint-foreground max-sm:w-control max-sm:justify-center max-sm:px-0",
        )
        .attrs({ type: "button", "aria-keyshortcuts": "Control+K Meta+K" })
        .on("click", Message.Toggled())
        .children(
          SearchIcon(h).class("size-4"),
          h.span.class("max-sm:sr-only").children("Find a player or clan"),
          h.kbd
            .class(
              "ml-auto rounded-tag border border-border-strong px-1.5 font-sans text-xs font-semibold max-sm:hidden",
            )
            .children("⌘K"),
        ),
      Dialog(h, {
        props: { open: isOpen, modal: "trap-focus" },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => Message.RequestedClose(),
          Settled: () => undefined,
        },
        view: (dialog) =>
          h.div.class("contents").children(
            dialog.portal(h.div)?.children(
              dialog.backdrop(h.div.class(backdropClass)),
              dialog
                .popup(
                  h.div.class(
                    "holds-page fixed top-24 left-1/2 flex w-full max-w-xl -translate-x-1/2 animate-appear flex-col overflow-hidden rounded-box border border-border-strong bg-popover shadow-popup",
                  ),
                )
                .attr("aria-label", "Search")
                .children(
                  Autocomplete(h, {
                    props: {
                      open: false,
                      inline: true,
                      value: term,
                      items: results.map((result) => ({
                        value: result.key,
                        label: labelOf(result),
                        group: result.group,
                      })),
                      filter: "none",
                      autoHighlight: "always",
                      keepHighlight: true,
                    },
                    onEmit: {
                      RequestedOpen: () => undefined,
                      RequestedClose: () => undefined,
                      Updated: ({ reason, value }) => {
                        if (reason !== "item-press") {
                          return Message.Typed({ term: value });
                        }
                        const picked = byKey.get(value.trimEnd());
                        return (
                          picked && Message.Picked({ route: picked.route })
                        );
                      },
                      Highlighted: () => undefined,
                      Settled: () => undefined,
                    },
                    view: (search) =>
                      h.div.class("flex flex-col").children(
                        h.div
                          .class("flex items-center gap-2 border-b px-4")
                          .children(
                            (isSearching
                              ? LoaderIcon(h).class("animate-spin")
                              : SearchIcon(h)
                            ).class("size-4 text-muted-foreground"),
                            search
                              .input(h.input)
                              .attrs({
                                placeholder: FIND,
                                "aria-label": FIND,
                              })
                              .class("h-12 w-full bg-transparent outline-none"),
                          ),
                        problem !== null &&
                          h.p
                            .key("problem")
                            .class("px-4 pt-3 text-danger")
                            .attr("role", "alert")
                            .children(problem),
                        search
                          .empty(h.div)
                          .children(
                            h.p
                              .class("p-6 text-center text-muted-foreground")
                              .children(
                                isSearching
                                  ? "Searching…"
                                  : "Nothing has that name.",
                              ),
                          ),
                        search
                          .list(h.div)
                          .attr("aria-label", "Results")
                          .class("max-h-112 overflow-y-auto p-1.5")
                          .children(
                            search.groups.map(({ items, key }) =>
                              search
                                .group({
                                  element: h.div.key(`${key}`),
                                  group: `${key}`,
                                })
                                .children(
                                  search
                                    .groupLabel({
                                      element: h.div.class(
                                        "px-2 pt-2 pb-1 text-xs font-semibold text-faint-foreground",
                                      ),
                                      group: `${key}`,
                                    })
                                    .children(`${key}`),
                                  items.map(({ value }) => {
                                    const result = byKey.get(value);
                                    return (
                                      result &&
                                      search
                                        .item({
                                          element: h.div.class(optionClass),
                                          value,
                                        })
                                        .children(ResultText(h, result))
                                    );
                                  }),
                                ),
                            ),
                          ),
                      ),
                  }),
                ),
            ),
          ),
      }),
    );
  },
});
