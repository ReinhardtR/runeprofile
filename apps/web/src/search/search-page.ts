import { Schema, Struct } from "effect";
import { Command, Head, Query, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlHead } from "effect/ui/html";
import { Autocomplete } from "effect/ui/kit";

import { MOST_FOUND } from "@runeprofile/contract/site/search";
import { UserIcon, UsersIcon } from "@runeprofile/ui/icons";
import { Loading, NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { SearchFrame, searchInputClass } from "@runeprofile/ui/search-field";
import { TabLinks } from "@runeprofile/ui/tabs";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import { TakeCursor } from "../browser/take-cursor.ts";
import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { AppRoute, SearchRoute } from "../routes.ts";
import { ClanDirectory } from "./clan-directory.ts";
import { countOf } from "./found.ts";
import {
  ListClans,
  ListSupportingClans,
  SearchClansAndGroups,
  SearchPlayers,
} from "./queries.ts";
import { type Search, opensWithEnter, resultsOf, typedIn } from "./results.ts";
import { searchShortcut } from "./shortcut.ts";

const TABS = {
  SearchPlayers: {
    label: "Players",
    field: "Find a player",
    icon: UserIcon,
    ask: "Type a name to find a player",
    none: "No player found",
    hint: "Players show up once they use our plugin.",
  },
  SearchClans: {
    label: "Clans",
    field: "Find a clan",
    icon: UsersIcon,
    ask: "Type a name to find a clan",
    none: "No clan found",
    hint: "Clans show up once a member uses our plugin.",
  },
  SearchGroups: {
    label: "Groups",
    field: "Find a group",
    icon: UsersIcon,
    ask: "Type a name to find a group",
    none: "No group found",
    hint: "Groups show up once a member uses our plugin.",
  },
};

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  ChangedTab: {},
  Answered: {},
  PressedEnter: { highlighted: Schema.NullOr(Schema.String) },
  WantedCursor: {},
  PickedSupportersPage: { page: Schema.Finite },
  RequestedMore: {},
  AskedAgain: {},
});
type Message = typeof Message.Type;

const Field = Html.ref("Field", "input");

const TryAgain = tryAgainFor(SearchPlayers, SearchClansAndGroups);

const queryOf = ({ route }: { readonly route: typeof SearchRoute.Type }) => {
  const q = typedIn(route);
  return q === "" ? undefined : { query: { q } };
};

const isBrowsing = (route: typeof SearchRoute.Type) =>
  route._tag === "SearchClans" && typedIn(route) === "";

const Model = Schema.Struct({
  /** It takes a moment until this is in the address too. */
  typed: Schema.NullOr(Schema.String),
  /** Enter was pressed before the answer was there. */
  opensFirst: Schema.Boolean,
  /** Came from another page, and not from another tab. */
  isNew: Schema.Boolean,
  supportersPage: Schema.Finite,
});

const initial: typeof Model.Type = {
  typed: null,
  opensFirst: false,
  isNew: true,
  supportersPage: 1,
};

const isInAddress = ($: {
  readonly model: typeof Model.Type;
  readonly props: Search["props"];
}) => $.model.typed === null || $.model.typed.trim() === typedIn($.props.route);

const AskForSupporters = Command.make("AskForSupporters", {}, () =>
  Query.invalidate(ListSupportingClans),
);

const goTo = (to: AppRoute) => Router.push(AppRoute, to).pipe(Command.asNoop);

const onChange = () => Message.Answered();

/** The one place to look for someone, or for a clan or a group. */
export const SearchPage = Html.component({
  name: "SearchPage",
  props: Schema.Struct({ route: SearchRoute }),
  model: Model,
  message: Message,
  restore: ({ supportersPage }) => ({ ...initial, supportersPage }),
  queries: {
    players: {
      query: SearchPlayers,
      debounce: "300 millis",
      args: ({ props }) => queryOf(props),
      onChange,
    },
    clansAndGroups: {
      query: SearchClansAndGroups,
      debounce: "300 millis",
      args: ({ props }) => queryOf(props),
      onChange,
    },
    supporting: {
      query: ListSupportingClans,
      args: ({ props }) => (isBrowsing(props.route) ? {} : undefined),
    },
    clans: {
      query: ListClans,
      args: ({ props }) => (isBrowsing(props.route) ? {} : undefined),
    },
  },
}).make({
  init: () => initial,
  onPropsChange: ({ route }, previous) =>
    route._tag === previous.route._tag ? undefined : Message.ChangedTab(),
  update: {
    Typed: ($, { text }) =>
      $.evolve({ typed: text, opensFirst: false }).run(
        Router.patchSearch(AppRoute, $.props.route, {
          q: text || undefined,
        }).pipe(Command.asNoop),
      ),
    ChangedTab: ($) =>
      $.evolve({ typed: null, opensFirst: false, isNew: false }),
    PressedEnter: ($, { highlighted }) => {
      const to = isInAddress($) ? opensWithEnter($, highlighted) : undefined;
      return to
        ? $.run(goTo(to))
        : $.evolve({ opensFirst: !isInAddress($) || resultsOf($).isSearching });
    },
    Answered: ($) => {
      if (!$.model.opensFirst || !isInAddress($)) return $.model;
      const { isSearching, rows } = resultsOf($);
      if (isSearching) return $.model;
      const done = $.evolve({ opensFirst: false });
      return rows[0] ? done.run(goTo(rows[0].to)) : done;
    },
    WantedCursor: ($) =>
      $.run(HtmlCommand.Focus.make({ ref: Field }).pipe(Command.asNoop)),
    PickedSupportersPage: ($, { page }) => $.evolve({ supportersPage: page }),
    RequestedMore: ($) => $.loadMore("clans"),
    AskedAgain: ($) =>
      $.reset("clans").run(AskForSupporters.make().pipe(Command.asNoop)),
  },
  subscriptions: () => [searchShortcut(Message.WantedCursor())],
  head: ({ props: { route } }) =>
    route._tag === "SearchClans" && route.search.q === undefined
      ? sharedHead({
          title: "Clans | RuneProfile",
          description:
            "Old School RuneScape clans on RuneProfile, with their members, collection logs and achievements.",
          path: AppRoute.SearchClans.href(),
        })
      : [
          Head.title(
            `Search ${TABS[route._tag].label.toLowerCase()} | RuneProfile`,
          ),
          HtmlHead.meta({ name: "robots", content: "noindex" }),
        ],
  view: (h, { isNew, supportersPage }) => {
    const { route } = h.props;
    const { players, clansAndGroups, supporting, clans } = h.queries;
    const text = route.search.q ?? "";
    const typed = typedIn(route);
    const tab = TABS[route._tag];

    const { found, rows } = resultsOf(h);
    const shown = found[route._tag];

    return h.div.children(
      Header(h, {
        props: { hasSearch: false, isClans: route._tag === "SearchClans" },
      }),
      h.main.class(containerClass, "min-h-svh pt-6 pb-16").children(
        h.h1.class("mb-5 text-page text-mark").children("Search"),
        Autocomplete(h, {
          props: {
            open: false,
            inline: true,
            value: text,
            items: rows.map(({ name, to }) => ({
              value: AppRoute.print(to),
              label: name,
            })),
            filter: "none",
            autoHighlight: "always",
            keepHighlight: true,
          },
          onEmit: {
            RequestedOpen: () => undefined,
            RequestedClose: () => undefined,
            // They are links, so a click needs no help.
            Updated: ({ value, reason }) =>
              reason === "item-press"
                ? undefined
                : Message.Typed({ text: value }),
            Highlighted: () => undefined,
            Settled: () => undefined,
          },
          view: (search) =>
            h.div.children(
              SearchFrame(h, {
                input: search
                  .input(
                    h.input.on("keydown", ({ key, composing }) =>
                      key === "Enter" && !composing
                        ? Message.PressedEnter({
                            highlighted: search.highlighted ?? null,
                          })
                        : undefined,
                    ),
                  )
                  .attrs({
                    placeholder: tab.field,
                    "aria-label": tab.field,
                    enterkeyhint: "go",
                    // Not where there is something to look through, as it
                    // brings up the keyboard of a phone.
                    autofocus:
                      isNew && text === "" && route._tag !== "SearchClans"
                        ? ""
                        : undefined,
                  })
                  .ref(Field)
                  .class(searchInputClass)
                  .onMount(TakeCursor()),
                isSearching:
                  typed !== "" && (players.waiting || clansAndGroups.waiting),
                onClear: text === "" ? undefined : Message.Typed({ text: "" }),
              }),
              TabLinks(h, {
                label: "What to search for",
                // A finger would get a keyboard over what it came for.
                onFollow: ({ pointerType }) =>
                  pointerType === "touch" ? undefined : Message.WantedCursor(),
                tabs: Struct.keys(TABS).map((tag) => ({
                  label: TABS[tag].label,
                  count: typed === "" ? undefined : countOf(found[tag]),
                  href: AppRoute[tag].href({ search: route.search }),
                  isOpen: route._tag === tag,
                })),
              }).class("mt-4 mb-6"),
              isBrowsing(route) &&
                ClanDirectory(h, {
                  supporting,
                  supportersPage,
                  onSupportersPage: (page) =>
                    Message.PickedSupportersPage({ page }),
                  clans,
                  onMore: Message.RequestedMore(),
                  onTryAgain: Message.AskedAgain(),
                }),
              search.empty(h.div).children(
                typed === ""
                  ? !isBrowsing(route) &&
                      Nothing(h, tab.ask, { icon: tab.icon, hint: tab.hint })
                  : shown === "searching"
                    ? Loading(h, "Searching…")
                    : shown === "failed"
                      ? NotLoaded(
                          h,
                          `Couldn't search for ${tab.label.toLowerCase()}`,
                          TryAgain(h, { props: { isAsking: false } }),
                        )
                      : Nothing(h, tab.none, {
                          icon: tab.icon,
                          hint: tab.hint,
                        }),
              ),
              search
                .list(h.div)
                .attr("aria-label", tab.label)
                .class(
                  rows.length > 0 &&
                    "max-w-3xl rounded-box border bg-card p-1.5",
                )
                .children(
                  rows.map(({ to, draw }) =>
                    search
                      .item({ element: h.div, value: AppRoute.print(to) })
                      .class(
                        "name-effect-flat rounded-control data-highlighted:bg-muted",
                      )
                      .children(
                        h.a
                          .attrs({ href: AppRoute.print(to), tabindex: "-1" })
                          .class("flex min-h-12 items-center gap-3 px-2 py-1.5")
                          .children(draw(h)),
                      ),
                  ),
                ),
              rows.length >= MOST_FOUND &&
                h.p
                  .class("mt-3 text-muted-foreground")
                  .children("There are more. Type more of the name."),
            ),
        }),
      ),
      Footer(h),
    );
  },
});
