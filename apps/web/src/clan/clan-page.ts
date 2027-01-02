import { Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { ChoiceRow } from "@runeprofile/ui/choice-row";
import { Skeleton } from "@runeprofile/ui/skeleton";
import { tabClass, tabCountClass, tabsClass } from "@runeprofile/ui/tabs";

import { BetaTag } from "../competition/beta-tag.ts";
import { ClanCompetitions } from "../competition/clan-competitions.ts";
import { CompetitionStrip } from "../competition/competition-strip.ts";
import { ListCompetitions } from "../competition/queries.ts";
import { containerClass } from "../layout/container.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { Hint, NotFound } from "../layout/not-found.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { AppRoute, ClanRoute } from "../routes.ts";
import { playerModels } from "../scene/preload-player.ts";
import { brandingOf } from "./branding.ts";
import { FEED_FILTERS } from "./feed-filters.ts";
import { Feed } from "./feed.ts";
import { Members } from "./members.ts";
import {
  GetClan,
  GetClanMembers,
  GetClanMoments,
  GetMembersWithoutProfile,
  clanIn,
} from "./queries.ts";
import { clanSearch } from "./search.ts";
import { Spotlight } from "./spotlight.ts";

/** Enough to stand in for the moments in a week without any. */
const LEADERS = { limit: 5, direction: "next" } as const;

const Message = UiSchema.TaggedEnum({ Picked: clanSearch });
type Message = typeof Message.Type;

const ClanNotFound = <M>(h: Html.H<M>, name: string) =>
  NotFound(h, {
    kind: "clan",
    name,
    search: { label: "Find a clan", action: AppRoute.SearchClans.href() },
    hints: Hint(h).children(
      h.p.children(
        "Nobody in this clan has a profile yet. Members show up here once they update their profile with the plugin.",
      ),
    ),
  });

const Tab = <M>(h: Html.H<M>, isOpen: boolean) =>
  h.button
    .attrs({ type: "button", role: "tab", "aria-selected": `${isOpen}` })
    .class(tabClass);

const Choices = (
  h: Html.H<Message>,
  options: {
    readonly search: (typeof ClanRoute.Type)["search"];
    readonly total: number;
  },
) => {
  const { tab, activity } = options.search;
  const filters = [undefined, ...Struct.keys(FEED_FILTERS)];
  return h.div
    .class(
      "mt-8 mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:border-b",
    )
    .children(
      h.div
        .attr("role", "tablist")
        .class(tabsClass, "max-sm:w-full sm:border-b-0")
        .children(
          Tab(h, !tab).on("click", Message.Picked({})).children("Activity"),
          Tab(h, tab === "members")
            .on("click", Message.Picked({ tab: "members" }))
            .children(
              "Members ",
              h.span.class(tabCountClass).children(`${options.total}`),
            ),
          Tab(h, tab === "competitions")
            .on("click", Message.Picked({ tab: "competitions" }))
            .children("Competitions ", BetaTag(h)),
        ),
      !tab &&
        ChoiceRow(h, {
          label: "Kind of activity",
          choices: filters.map((filter) => ({
            label: filter ? FEED_FILTERS[filter].label : "All",
            isPicked: activity === filter,
            onPick: Message.Picked({ activity: filter }),
          })),
        }),
    );
};

const ClanFailure = pageFailureFor(GetClan);

export const ClanPage = Html.component({
  name: "ClanPage",
  props: Schema.Struct({ route: ClanRoute }),
  model: Schema.Null,
  message: Message,
  queries: {
    clan: {
      query: GetClan,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(clanIn(props.route.params), (params) => ({
            params,
            query: LEADERS,
          })),
        ),
    },
    moments: {
      query: GetClanMoments,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(clanIn(props.route.params), (params) => ({ params })),
        ),
    },
    competitions: {
      query: ListCompetitions,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(clanIn(props.route.params), ({ name }) => ({ name })),
        ),
    },
  },
})
  .make({
    init: () => null,
    update: {
      Picked: ($, { tab, activity }) =>
        $.run(
          Router.patchSearch(
            AppRoute,
            $.props.route,
            { tab, activity },
            { history: "replace", scroll: false },
          ).pipe(Command.asNoop),
        ),
    },
    head: ({ props, queries }) => {
      const name = Option.match(AsyncResult.value(queries.clan), {
        onNone: () => props.route.params.name,
        onSome: (clan) => clan.name,
      });
      return sharedHead({
        title: `${name} (Clan) | RuneProfile`,
        description: `View the ${name} clan's Old School RuneScape progress and achievements on RuneProfile.`,
        path: AppRoute.Clan.href({ params: { name } }),
      });
    },
    view: (h) => {
      const { params, search } = h.props.route;
      const asked = clanIn(params);
      if (Option.isNone(asked)) return ClanNotFound(h, params.name);
      const { name } = asked.value;
      const { clan, moments, competitions } = h.queries;
      const failure = AsyncResult.builder(clan)
        .onErrorTag("ClanNotFound", () => ClanNotFound(h, name))
        .onFailure((_, failure) => ClanFailure(h, failure))
        .orNull();
      if (failure) return failure;
      const loaded = Option.getOrUndefined(AsyncResult.value(clan));
      const open = Option.match(AsyncResult.value(competitions), {
        onNone: () => [],
        onSome: ({ pages }) => pages[0]?.open ?? [],
      });
      return h.div.children(
        Header(h, {}),
        h.main.class(containerClass, "min-h-svh pt-6 pb-16").children(
          Spotlight(h, {
            props: {
              name,
              clan: loaded,
              moments: AsyncResult.isFailure(moments)
                ? []
                : Option.getOrUndefined(AsyncResult.value(moments))?.moments,
              branding: loaded?.page ? brandingOf(loaded.page) : undefined,
              heading: "h1",
            },
          }),
          // That tab has them larger.
          search.tab !== "competitions" &&
            CompetitionStrip(h, { key: "strip", props: { open } }),
          h.div
            .key("tabs")
            // Or all of it moves down when there is a strip after all.
            .class(AsyncResult.isInitial(competitions) && "invisible")
            .children(
              loaded
                ? Choices(h, { search, total: loaded.total })
                : Skeleton(h).class("mt-8 mb-5 h-control w-48"),
              // The feed doesn't wait for the clan, so a link to it loads both.
              search.tab === "competitions"
                ? ClanCompetitions(h, { props: { name } })
                : search.tab === "members"
                  ? loaded
                    ? Members(h, { props: { name } })
                    : Skeleton(h).class("h-64 w-full")
                  : Feed(h, { props: { name, filter: search.activity } }),
            ),
        ),
        Footer(h),
      );
    },
  })
  .pipe(
    Component.provide([
      GetClanMembers.layer,
      GetMembersWithoutProfile.layer,
      playerModels,
    ]),
  );
