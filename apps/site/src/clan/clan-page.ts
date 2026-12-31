import { Option, Schema, Struct } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Skeleton } from "../components/skeleton.ts";
import { Footer } from "../layout/footer.ts";
import { sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { HomeLink } from "../layout/home-link.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { markStatus } from "../layout/page-status.ts";
import { AppRoute, ClanRoute } from "../routes.ts";
import { playerModels } from "../scene/preload-player.ts";
import { brandingOf } from "./branding.ts";
import { FEED_FILTERS } from "./feed-filters.ts";
import { Feed, FeedSkeleton } from "./feed.ts";
import { Members } from "./members.ts";
import {
  GetClan,
  GetClanMembers,
  GetClanMoments,
  ListClanActivities,
  clanIn,
} from "./queries.ts";
import { clanSearch } from "./search.ts";
import { Spotlight } from "./spotlight.ts";

/** Enough to stand in for the moments in a week without any. */
const LEADERS = { limit: 5, direction: "next" } as const;

const Message = UiSchema.TaggedEnum({ Picked: clanSearch });
type Message = typeof Message.Type;

const ClanNotFound = <M>(h: Html.H<M>) =>
  markStatus(h, 404)
    .class("flex min-h-screen flex-col items-center justify-center gap-y-4")
    .children(
      h.p.class("text-2xl text-primary-foreground").children("Clan not found"),
      h.p
        .class("text-center text-muted-foreground")
        .children(
          "Nobody in this clan has a profile yet.",
          h.br,
          "Members show up here once they update their profile with the plugin.",
        ),
      HomeLink(h),
    );

const Tab = <M>(h: Html.H<M>, isActive: boolean) =>
  h.button
    .attrs({ type: "button", role: "tab" })
    .attr("aria-selected", `${isActive}`)
    .class(
      "-mb-px cursor-pointer border-b-2 border-transparent pb-3 font-semibold text-muted-foreground hover:text-foreground aria-selected:border-primary aria-selected:text-foreground",
    );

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
      "mb-5 mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b",
    )
    .children(
      h.div
        .attr("role", "tablist")
        .class("flex gap-x-6")
        .children(
          Tab(h, !tab).on("click", Message.Picked({})).children("Activity"),
          Tab(h, tab === "members")
            .on("click", Message.Picked({ tab: "members" }))
            .children(
              "Members ",
              h.span
                .class("ml-1 text-xs tabular-nums text-muted-foreground")
                .children(`${options.total}`),
            ),
        ),
      !tab &&
        h.div.class("flex overflow-x-auto pb-2").children(
          filters.map((filter) =>
            h.button
              .key(filter ?? "all")
              .attr("type", "button")
              .attr("aria-pressed", `${activity === filter}`)
              .on("click", Message.Picked({ activity: filter }))
              .class(
                "cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground",
              )
              .children(filter ? FEED_FILTERS[filter].label : "All"),
          ),
        ),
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
      if (Option.isNone(asked)) return ClanNotFound(h);
      const { name } = asked.value;
      const { clan, moments } = h.queries;
      const failure = AsyncResult.builder(clan)
        .onErrorTag("ClanNotFound", () => ClanNotFound(h))
        .onFailure((_, failure) => ClanFailure(h, failure))
        .orNull();
      if (failure) return failure;
      const loaded = Option.getOrUndefined(AsyncResult.value(clan));
      return h.div.children(
        Header(h, {}),
        h.main
          .class("mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-6")
          .children(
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
            loaded
              ? Choices(h, { search, total: loaded.total })
              : Skeleton(h).class("mb-9 mt-8 h-7 w-48"),
            search.tab === "members"
              ? loaded
                ? Members(h, { props: { name } })
                : Skeleton(h).class("h-64 w-full")
              : loaded
                ? Feed(h, { props: { name, filter: search.activity } })
                : FeedSkeleton(h),
          ),
        Footer(h),
      );
    },
  })
  .pipe(
    Component.provide([
      GetClanMembers.layer,
      ListClanActivities.layer,

      playerModels,
    ]),
  );
