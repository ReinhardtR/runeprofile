import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { SearchIcon } from "@runeprofile/ui/icons";
import { inputClass } from "@runeprofile/ui/input";
import { Nothing } from "@runeprofile/ui/nothing";
import { TabLinks } from "@runeprofile/ui/tabs";

import { knownAs } from "../accounts/known-as.ts";
import { BanRow } from "../bans/ban-row.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import { RefusedRow } from "../bans/refused-row.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { SentPageBox } from "../clan-pages/sent-page-view.ts";
import { Loaded } from "../components/loaded.ts";
import { AppRoute } from "../routes.ts";

const Message = UiSchema.TaggedEnum({ UpdatedSearch: { q: Schema.String } });

const TABS = [
  {
    tab: undefined,
    label: "Banned",
    hint: "The API refuses these players, and their profile is off the site. Ban someone on their own page.",
  },
  {
    tab: "refused",
    label: "Refused",
    hint: "New profiles with data that the real game can't produce. They get their profile once they sync normal data. Who keeps trying for a week, with a name that the hiscores never knew, is banned.",
  },
  {
    tab: "clan-pages",
    label: "Clan pages",
    hint: "What clan supporters put on the page of their clan. A clan is approved once: later changes show right away, until you take the page down.",
  },
] as const;

const countOf = <A, E>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, E>,
): string | undefined =>
  AsyncResult.isSuccess(result) ? `${result.value.length}` : undefined;

/** The lists of players that we have. Anyone else is found with the search. */
export const PlayersPage = Html.component({
  name: "PlayersPage",
  props: Schema.Struct({ route: AppRoute.subset(["Players"]) }),
  model: Schema.Null,
  message: Message,
  queries: {
    bans: { query: ListBans, args: () => ({}) },
    refused: { query: ListRefusedProfiles, args: () => ({}) },
    pages: { query: ListClanPages, args: () => ({}) },
  },
}).make({
  init: () => null,
  update: {
    UpdatedSearch: ($, { q }) =>
      $.run(
        Router.patchSearch(AppRoute, $.props.route, {
          q: q === "" ? undefined : q,
        }).pipe(Command.asNoop),
      ),
  },
  head: () => [Head.title("Players")],
  view: (h) => {
    const { q = "", tab: open } = h.props.route.search;
    const { bans, pages, refused } = h.queries;
    const counts = [countOf(bans), countOf(refused), countOf(pages)];
    const term = q.trim().toLowerCase();
    const matches = (...texts: ReadonlyArray<string | null>) =>
      texts.some((text) => text?.toLowerCase().includes(term));
    const nobody = Nothing(
      h,
      term === "" ? "Nobody" : "Nobody here matches that",
      { icon: SearchIcon },
    ).key("nobody");
    return h.div.class("flex flex-col gap-4.5").children(
      h.h1.class("sr-only").children("Players"),
      TabLinks(h, {
        label: "Lists",
        tabs: TABS.map(({ label, tab }, i) => ({
          label,
          count: counts[i],
          href: AppRoute.Players.href({ search: { tab } }),
          isOpen: open === tab,
        })),
      }),
      h.div.class("flex items-start justify-between gap-6").children(
        h.p
          .class("max-w-3xl text-muted-foreground")
          .children(TABS.find(({ tab }) => tab === open)?.hint),
        h.input
          .class(inputClass, "max-w-64")
          .attrs({
            type: "search",
            "aria-label": "Search in this list",
            placeholder: "Search in this list",
          })
          .value(q)
          .on("input", ({ value }) => Message.UpdatedSearch({ q: value })),
      ),
      open === undefined &&
        Loaded(h, bans, (bans) => {
          const shown = bans.filter(({ note, reason, username }) =>
            matches(username, BAN_REASONS[reason], note),
          );
          return shown.length === 0
            ? nobody
            : h.ul.key("bans").children(shown.map((ban) => BanRow(h, ban)));
        }),
      open === "refused" &&
        Loaded(h, refused, (refused) => {
          const shown = refused.filter(({ username }) => matches(username));
          return shown.length === 0
            ? nobody
            : h.ul
                .key("refused")
                .children(shown.map((profile) => RefusedRow(h, profile)));
        }),
      open === "clan-pages" &&
        Loaded(h, pages, (pages) => {
          const shown = pages.filter((page) =>
            matches(page.clanName, knownAs(page)),
          );
          return shown.length === 0
            ? nobody
            : h.div
                .key("pages")
                .class("grid items-start gap-4.5 lg:grid-cols-2")
                .children(shown.map((page) => SentPageBox(h, page)));
        }),
    );
  },
});
