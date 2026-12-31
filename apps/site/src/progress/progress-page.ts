import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Command, Component, Router, type View } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import type { Progress as ProgressData } from "@runeprofile/contract/site/profiles";

import { itemAtlasQuery } from "../api/item-atlas.ts";
import { Models } from "../api/models.ts";
import { LoadingNote, Skeleton } from "../components/skeleton.ts";
import { accountTypeIcon } from "../components/sprites.ts";
import { formatRelativeTime } from "../format/dates.ts";
import { Footer } from "../layout/footer.ts";
import { shareImage, sharedHead } from "../layout/head.ts";
import { Header } from "../layout/header.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { PlayerNotFound } from "../layout/player-not-found.ts";
import { playerIn } from "../profile/queries.ts";
import { AppRoute, ProgressRoute } from "../routes.ts";
import { PlayerPortrait } from "../scene/player-portrait.ts";
import { SupporterName } from "../supporter/supporter-name.ts";
import { formatAmount, formatNumber } from "./amounts.ts";
import { DayRange, isSameRange } from "./days.ts";
import { Graph } from "./graph.ts";
import { KillsView } from "./kills-view.ts";
import { LogView } from "./log-view.ts";
import { Message } from "./messages.ts";
import { kindOf, periodOf, stepsBackTo } from "./periods.ts";
import { Picture } from "./pictures.ts";
import { type Progress, progressOf, seriesOf } from "./progress.ts";
import { GetProgress } from "./queries.ts";
import type { ProgressSearch } from "./search.ts";
import { ALL } from "./series.ts";
import { Toolbar, TrackingNote } from "./toolbar.ts";
import { Totals } from "./totals.ts";
import { XpView } from "./xp-view.ts";

type H = Html.H<Message>;

const GraphCard = Html.ref("GraphCard", "section");

const Model = Schema.Struct({
  stepsBack: Schema.Int,
  /** Picked in the graph or the calendar. Everything is then only about those. */
  selection: Schema.NullOr(DayRange),
});
type Model = typeof Model.Type;

const ProgressFailure = pageFailureFor(GetProgress);

/** What a player gained over time, and when. */
export const ProgressPage = Html.component({
  name: "ProgressPage",
  props: Schema.Struct({ route: ProgressRoute }),
  model: Model,
  message: Message,
  queries: {
    atlas: itemAtlasQuery,
    progress: {
      query: GetProgress,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(playerIn(props.route.params), (params) => ({ params })),
        ),
    },
  },
})
  .make({
    init: () => ({ stepsBack: 0, selection: null }),
    update: ($, message) => {
      const { search } = $.props.route;
      const patch = (change: ProgressSearch) =>
        Router.patchSearch(AppRoute, $.props.route, change, {
          history: "replace",
          scroll: false,
        }).pipe(Command.asNoop);
      const toggled = (days: DayRange) =>
        isSameRange($.model.selection, days) ? null : days;

      return Message.match(message, {
        PickedView: ({ view }) => $.run(patch({ view, show: undefined })),
        PickedPeriod: ({ period }) =>
          $.set({ stepsBack: 0, selection: null }).run(patch({ period })),
        Stepped: ({ steps }) =>
          $.set({ stepsBack: $.model.stepsBack + steps, selection: null }),
        PickedSeries: ({ id }) =>
          $.run(
            patch({ show: id === search.show || id === ALL ? undefined : id }),
            HtmlCommand.measure(GraphCard, (rect) =>
              Message.MeasuredGraph({
                isAboveScreen: Option.exists(rect, ({ top }) => top < 0),
              }),
            ),
          ),
        MeasuredGraph: ({ isAboveScreen }) =>
          isAboveScreen
            ? $.run(
                HtmlCommand.ScrollIntoView.make({
                  ref: GraphCard,
                  options: { block: "start" },
                }).pipe(Command.asNoop),
              )
            : $.model,
        PickedDays: ({ days }) => $.evolve({ selection: toggled(days) }),
        PickedCalendarDay: ({ day }) =>
          $.set({
            stepsBack: AsyncResult.isSuccess($.queries.progress)
              ? stepsBackTo($.queries.progress.value, kindOf(search), day)
              : 0,
            selection: toggled({ from: day, to: day }),
          }),
        ClearedDays: () => $.evolve({ selection: null }),
      });
    },
    head: ({ props, queries }) => {
      const username = AsyncResult.isSuccess(queries.progress)
        ? queries.progress.value.username
        : props.route.params.username;
      return [
        ...sharedHead({
          title: `${username}'s progress | RuneProfile`,
          description: `See what ${username} gained in Old School RuneScape: XP, boss kills and collection log slots over time.`,
          path: AppRoute.Progress.href({ params: { username } }),
        }),
        ...shareImage(username),
      ];
    },
    view: (h, model) => {
      const { params, search } = h.props.route;
      const { username } = params;
      if (Option.isNone(playerIn(params))) {
        return PlayerNotFound(h, { username });
      }
      return AsyncResult.builder(h.queries.progress)
        .onSuccess((data) =>
          Layout(h, [
            PlayerHeader(h, data, progressOf(data)),
            ...Overview(h, {
              username: data.username,
              progress: progressOf(data),
              search,
              model,
              atlas: h.queries.atlas,
            }),
          ]),
        )
        .onErrorTag("AccountNotFound", () => PlayerNotFound(h, { username }))
        .onFailure((_, failure) => ProgressFailure(h, failure))
        .orElse(() => Layout(h, Loading(h)));
    },
  })
  .pipe(Component.provide([Models.layer]));

const Layout = <const C extends View.Children<Message>>(h: H, content: C) =>
  h.div.children(
    Header(h, {}),
    h.main
      .class(
        "mx-auto min-h-screen w-full max-w-[1140px] px-4 pb-16 pt-4 tabular-nums",
      )
      .children(content),
    Footer(h),
  );

const Loading = (h: H) =>
  [
    LoadingNote(h),
    Skeleton(h).class("mb-5 h-[60px] w-72 max-w-full"),
    Skeleton(h).class("mb-5 h-10"),
    Skeleton(h).class("h-[540px]"),
    Skeleton(h).class("mt-4 h-80"),
  ] as const;

const PlayerHeader = (h: H, data: ProgressData, progress: Progress) => {
  const { username, accountType, perks, updatedAt } = data;
  const icon = accountTypeIcon(accountType.key);
  return h.div.class("mb-5 flex items-center gap-x-3.5").children(
    h.div
      .class(
        "relative size-[60px] shrink-0 overflow-hidden rounded-lg border bg-card bg-[radial-gradient(circle_at_50%_40%,rgb(255_255_255/0.12),transparent_75%)]",
      )
      .children(PlayerPortrait(h, { username, cropTop: 0.34 })),
    h.div.class("min-w-0").children(
      h.h1
        .class(
          "flex min-w-0 items-center gap-x-1.5 font-runescape text-3xl font-bold leading-none text-osrs-white solid-text-shadow",
        )
        .children(
          icon && Picture(h, { src: icon, size: 18 }),
          SupporterName(h, {
            username,
            perks,
            badgeSize: 18,
            class: "truncate",
          }),
        ),
      h.p
        .class("mt-1 text-sm text-muted-foreground")
        .children(
          `Total level ${formatNumber(progress.totalLevel)} · ${formatAmount(progress.xp.total)} XP · `,
          h.span
            .class("whitespace-nowrap")
            .children(`Updated ${formatRelativeTime(updatedAt)}`),
        ),
    ),
  );
};

const Overview = (
  h: H,
  options: {
    readonly username: string;
    readonly progress: Progress;
    readonly search: ProgressSearch;
    readonly model: Model;
    readonly atlas: Parameters<typeof Graph>[1]["atlas"];
  },
) => {
  const { username, progress, search, atlas } = options;
  const { stepsBack, selection } = options.model;
  const { view } = search;
  const kind = kindOf(search);
  const period = periodOf(progress, kind, stepsBack);
  const latest = periodOf(progress, kind, 0);
  const range = selection ?? period;
  const { all, parts } = seriesOf(progress, view);
  const series = parts.find(({ id }) => id === search.show) ?? all;
  const viewOptions = { progress, range, selected: series.id, atlas };

  return [
    Toolbar(h, { username, progress, kind, stepsBack, selection }),
    TrackingNote(h, progress, period),
    h.section
      .ref(GraphCard)
      .class("scroll-mt-20 overflow-hidden rounded-lg border bg-card")
      .children(
        Totals(h, {
          progress,
          range,
          previous:
            selection || kind === "all"
              ? null
              : periodOf(progress, kind, stepsBack + 1),
          view,
        }),
        Graph(h, {
          progress,
          series,
          period,
          range,
          latest,
          selection,
          atlas,
        }),
      ),
    h.div
      .key(view ?? "xp")
      .class("mt-4 grid gap-4")
      .children(
        view === "kills"
          ? KillsView(h, viewOptions)
          : view === "log"
            ? LogView(h, { ...viewOptions, selection })
            : XpView(h, { ...viewOptions, latest }),
      ),
  ] as const;
};
