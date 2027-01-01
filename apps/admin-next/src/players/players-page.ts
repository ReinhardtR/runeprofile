import { Array, Predicate, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Head, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BAN_REASONS } from "@runeprofile/runescape";
import { SearchIcon } from "@runeprofile/ui/icons";
import { Nothing } from "@runeprofile/ui/nothing";
import { SearchField } from "@runeprofile/ui/search-field";
import { TabLinks } from "@runeprofile/ui/tabs";

import { knownAs } from "../accounts/known-as.ts";
import { BanRow } from "../bans/ban-row.ts";
import { LetInRow } from "../bans/let-in-row.ts";
import { ListBans, ListRefusedProfiles } from "../bans/queries.ts";
import {
  BlockedClanRow,
  ClaimRow,
  GivenClanRow,
  NamelessClanRow,
} from "../clan-owners/clan-rows.ts";
import {
  ListBlockedClans,
  ListClanClaims,
  ListGivenClans,
  ListNamelessClans,
} from "../clan-owners/queries.ts";
import { ListClanPages } from "../clan-pages/queries.ts";
import { SentPageBox } from "../clan-pages/sent-page-view.ts";
import { Loaded } from "../components/loaded.ts";
import { AppRoute } from "../routes.ts";
import {
  isClaimWaiting,
  isPageWaiting,
  isRefusalWaiting,
} from "../waiting/is-waiting.ts";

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
    tab: "clans",
    label: "Clans",
    find: "Find a clan or who claimed it",
    hint: "Clans that you blocked or that lost their name to another one, and claims that don't wait for you. To change who owns a clan, open it.",
  },
  {
    tab: "clans-given",
    label: "Went by themselves",
    find: "Find a clan or who got it",
    hint: "These clans went to who claimed them a month earlier, as nobody said that it was someone else's. Take one back when that was wrong.",
  },
  {
    tab: "clan-pages",
    label: "Clan pages",
    find: "Find a clan page",
    hint: "What owners and staff put on the page of their clan. You approve it once for each owner. Later changes show right away, until you take the page down.",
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
    blocked: { query: ListBlockedClans, args: () => ({}) },
    claims: { query: ListClanClaims, args: () => ({}) },
    given: { query: ListGivenClans, args: () => ({}) },
    nameless: { query: ListNamelessClans, args: () => ({}) },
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
    const { bans, blocked, claims, given, nameless, pages, refused } =
      h.queries;
    const letIn = AsyncResult.map(
      refused,
      Array.filter(Predicate.not(isRefusalWaiting)),
    );
    const decidedPages = AsyncResult.map(
      pages,
      Array.filter(Predicate.not(isPageWaiting)),
    );
    const clans = AsyncResult.map(
      AsyncResult.all({ blocked, claims, nameless }),
      ({ blocked, claims, nameless }) => [
        ...blocked.map((clan) => ({
          names: [clan.name],
          view: BlockedClanRow(h, clan),
        })),
        ...nameless.map((clan) => ({
          names: [clan.name, clan.owner && knownAs(clan.owner)],
          view: NamelessClanRow(h, clan),
        })),
        ...claims.filter(Predicate.not(isClaimWaiting)).map((claim) => ({
          names: [claim.clanName, knownAs(claim)],
          view: ClaimRow(h, claim),
        })),
      ],
    );
    const counts = [
      countOf(bans),
      countOf(letIn),
      countOf(clans),
      countOf(given),
      countOf(decidedPages),
    ];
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
            onType: (q) => Message.UpdatedSearch({ q }),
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
      open === "clans" &&
        Loaded(h, clans, (clans) => {
          const shown = clans.filter(({ names }) => matches(...names));
          return shown.length === 0
            ? nobody
            : h.ul.key("clans").children(shown.map(({ view }) => view));
        }),
      open === "clans-given" &&
        Loaded(h, given, (given) => {
          const shown = given.filter(({ name, owner }) =>
            matches(name, knownAs(owner)),
          );
          return shown.length === 0
            ? nobody
            : h.ul
                .key("given")
                .children(shown.map((clan) => GivenClanRow(h, clan)));
        }),
      open === "clan-pages" &&
        Loaded(h, decidedPages, (pages) => {
          const shown = pages.filter((page) =>
            matches(page.clanName, page.owner && knownAs(page.owner)),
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
