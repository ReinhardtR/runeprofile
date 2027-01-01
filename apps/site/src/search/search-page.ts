import { Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html, HtmlCommand, HtmlHead } from "effect/ui/html";
import { Autocomplete } from "effect/ui/kit";

import { MOST_FOUND } from "@runeprofile/contract/site/search";
import { UserIcon, UsersIcon } from "@runeprofile/ui/icons";
import { Loading, NotLoaded, Nothing } from "@runeprofile/ui/nothing";
import { TabLinks } from "@runeprofile/ui/tabs";
import { tryAgainFor } from "@runeprofile/ui/try-again";

import {
  SearchFrame,
  TakeCursor,
  searchInputClass,
} from "../components/search-field.ts";
import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { AppRoute, SearchRoute } from "../routes.ts";
import { ClanDirectory } from "./clan-directory.ts";
import { type Found, countOf, foundIn } from "./found.ts";
import {
  ListClans,
  ListSupportingClans,
  SearchClansAndGroups,
  SearchPlayers,
} from "./queries.ts";
import { type Row, clanRow, groupRow, playerRow } from "./rows.ts";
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
    ask: "Type the name of a group",
    none: "No group with that name",
    hint: "Type all of its name. Groups show up once a member uses our plugin.",
  },
};

type Tag = keyof typeof TABS;

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  PressedEnter: { to: AppRoute },
  PressedShortcut: {},
  RequestedMore: {},
  AskedAgain: {},
});
type Message = typeof Message.Type;

const Field = Html.ref("Field", "input");

const TryAgain = tryAgainFor(SearchPlayers, SearchClansAndGroups);

const typedIn = ({ search }: typeof SearchRoute.Type) =>
  (search.q ?? "").trim();

const rowsOf = <A>(
  found: Found<A>,
  row: (item: A) => Row<Message>,
): Found<Row<Message>> => (typeof found === "string" ? found : found.map(row));

const queryOf = ({ route }: { readonly route: typeof SearchRoute.Type }) => {
  const q = typedIn(route);
  return q === "" ? undefined : { query: { q } };
};

const isBrowsing = (route: typeof SearchRoute.Type) =>
  route._tag === "SearchClans" && typedIn(route) === "";

/** The one place to look for someone, or for a clan or a group. */
export const SearchPage = Html.component({
  name: "SearchPage",
  props: Schema.Struct({ route: SearchRoute }),
  model: Schema.Null,
  message: Message,
  queries: {
    players: {
      query: SearchPlayers,
      debounce: "300 millis",
      args: ({ props }) => queryOf(props),
    },
    clansAndGroups: {
      query: SearchClansAndGroups,
      debounce: "300 millis",
      args: ({ props }) => queryOf(props),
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
  init: () => null,
  update: {
    Typed: ($, { text }) =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, {
          q: text || undefined,
        }).pipe(Command.asNoop),
      ),
    PressedEnter: ($, { to }) =>
      $.run(Router.push(AppRoute, to).pipe(Command.asNoop)),
    PressedShortcut: ($) =>
      $.run(HtmlCommand.Focus.make({ ref: Field }).pipe(Command.asNoop)),
    RequestedMore: ($) => $.loadMore("clans"),
    AskedAgain: ($) => $.reset("clans"),
  },
  subscriptions: () => [searchShortcut(Message.PressedShortcut())],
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
  view: (h) => {
    const { route } = h.props;
    const { players, clansAndGroups, supporting, clans } = h.queries;
    const text = route.search.q ?? "";
    const typed = typedIn(route);
    const tab = TABS[route._tag];

    const found: Record<Tag, Found<Row<Message>>> = {
      SearchPlayers: rowsOf(
        foundIn(players, typed, ({ username, perks }) => ({
          name: username,
          isSupporter: perks !== null,
        })),
        (player) => playerRow(h, player),
      ),
      SearchClans: rowsOf(
        foundIn(
          AsyncResult.map(clansAndGroups, ({ clans }) => clans),
          typed,
          (clan) => clan,
        ),
        (clan) => clanRow(h, clan),
      ),
      SearchGroups: rowsOf(
        foundIn(
          AsyncResult.map(clansAndGroups, ({ groups }) => groups),
          typed,
          ({ name }) => ({ name, isSupporter: false }),
        ),
        (group) => groupRow(h, group),
      ),
    };
    // Only its whole name finds a group, so until then a 0 would be wrong.
    const isCounted = (tag: Tag) =>
      typed !== "" && !(tag === "SearchGroups" && found[tag].length === 0);
    const shown = found[route._tag];
    const rows = typed === "" || typeof shown === "string" ? [] : shown;

    return h.div.children(
      Header(h, { props: { hasSearch: false } }),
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
                    h.input.on("keydown", ({ key, composing }) => {
                      const picked = rows.find(
                        ({ to }) => AppRoute.print(to) === search.highlighted,
                      );
                      return key === "Enter" && !composing && picked
                        ? Message.PressedEnter({ to: picked.to })
                        : undefined;
                    }),
                  )
                  .attrs({
                    placeholder: tab.field,
                    "aria-label": tab.field,
                    enterkeyhint: "go",
                    // Not where there is something to look through, as it
                    // brings up the keyboard of a phone.
                    autofocus:
                      text === "" && route._tag !== "SearchClans"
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
                tabs: Struct.keys(TABS).map((tag) => ({
                  label: TABS[tag].label,
                  count: isCounted(tag) ? countOf(found[tag]) : undefined,
                  href: AppRoute[tag].href({ search: route.search }),
                  isOpen: route._tag === tag,
                })),
              }).class("mt-4 mb-6"),
              isBrowsing(route) &&
                ClanDirectory(h, {
                  supporting,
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
                          .children(draw()),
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
