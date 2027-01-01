import { Array, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { TabLinks } from "@runeprofile/ui/tabs";

import { knownAs } from "../accounts/known-as.ts";
import { BanRow } from "../bans/ban-row.ts";
import { LetInRow } from "../bans/let-in-row.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { SentPageBox } from "../clan-pages/sent-page-view.ts";
import { Loaded } from "../components/loaded.ts";
import { SearchField } from "../components/search-field.ts";
import { AppRoute } from "../routes.ts";
import { isPageWaiting, isRefusalWaiting } from "../waiting/is-waiting.ts";

const Message = UiSchema.TaggedEnum({ UpdatedSearch: { q: Schema.String } });

const TABS = [
  {
    tab: undefined,
    label: "Banned",
    find: "Find a banned player",
    hint: "The API refuses these players, and their profile is off the site. Ban someone on their own page.",
  },
  {
    tab: "let-in",
    label: "Let in",
    find: "Find a player you let in",
    hint: "They were refused before, or banned without a profile. Their next sync makes their profile, whatever is in it, and then they are off this list.",
  },
  {
    tab: "clan-pages",
    label: "Clan pages",
    find: "Find a clan page",
    hint: "What clan supporters put on the page of their clan. A clan is approved once: later changes show right away, until you take the page down. A page that another one replaced is kept, and can be approved again.",
  },
] as const;

const countOf = <A, E>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, E>,
): string | undefined =>
  AsyncResult.isSuccess(result) ? `${result.value.length}` : undefined;

/** What was decided about players and clans, and the way back. */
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
  head: () => [Head.title("Decided")],
  view: (h) => {
    const { q = "", tab: open } = h.props.route.search;
    const { find, hint } = TABS.find(({ tab }) => tab === open) ?? TABS[0];
    const { bans, pages, refused } = h.queries;
    const letIn = AsyncResult.map(
      refused,
      Array.filter(Predicate.not(isRefusalWaiting)),
    );
    const decidedPages = AsyncResult.map(
      pages,
      Array.filter(Predicate.not(isPageWaiting)),
    );
    const counts = [countOf(bans), countOf(letIn), countOf(decidedPages)];
    const term = q.trim().toLowerCase();
    const matches = (...texts: ReadonlyArray<string | null>) =>
      texts.some((text) => text?.toLowerCase().includes(term));
    const nobody = Nothing(
      h,
      term === "" ? "Nobody" : "Nobody here matches that",
      { icon: SearchIcon },
    ).key("nobody");
    return h.div.class("flex flex-col gap-4").children(
      h.h1.class("sr-only").children("What you decided"),
      TabLinks(h, {
        label: "Lists",
        tabs: TABS.map(({ label, tab }, i) => ({
          label,
          count: counts[i],
          href: AppRoute.Players.href({ search: { tab } }),
          isOpen: open === tab,
        })),
      }),
      h.div
        .class("flex items-start justify-between gap-4 max-lg:flex-col")
        .children(
          h.p.class("max-w-3xl text-muted-foreground").children(hint),
          SearchField(h, {
            label: find,
            value: q,
            onUpdate: (q) => Message.UpdatedSearch({ q }),
          }),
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
      open === "let-in" &&
        Loaded(h, letIn, (letIn) => {
          const shown = letIn.filter(({ username }) => matches(username));
          return shown.length === 0
            ? nobody
            : h.ul
                .key("let in")
                .children(shown.map((profile) => LetInRow(h, profile)));
        }),
      open === "clan-pages" &&
        Loaded(h, decidedPages, (pages) => {
          const shown = pages.filter((page) =>
            matches(page.clanName, knownAs(page)),
          );
          return shown.length === 0
            ? nobody
            : h.div
                .key("pages")
                .class("grid grid-cols-1 items-start gap-4 lg:grid-cols-2")
                .children(shown.map((page) => SentPageBox(h, page)));
        }),
    );
  },
});
