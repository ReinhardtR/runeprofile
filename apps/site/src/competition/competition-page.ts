import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";

import { MoreButton } from "../components/more-button.ts";
import { sharedHead } from "../layout/head.ts";
import { Hint, NotFound } from "../layout/not-found.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { AppRoute, CompetitionRoute } from "../routes.ts";
import { CompetitionLayout, LoadingCompetition } from "./competition-layout.ts";
import { CompetitionView } from "./competition-view.ts";
import { metricsText } from "./metrics.ts";
import { GetCompetition, competitionIn } from "./queries.ts";
import { Ranking } from "./ranking.ts";

const Message = UiSchema.TaggedEnum({ RequestedMore: {} });

export const CompetitionNotFound = <M>(h: Html.H<M>) =>
  NotFound(h, {
    title: "This competition isn't here",
    search: { label: "Find a clan", action: AppRoute.SearchClans.href() },
    hints: Hint(h).children(
      h.p.children(
        "Its clan may have deleted it. Their other competitions are on the clan's page.",
      ),
    ),
  });

const CompetitionFailure = pageFailureFor(GetCompetition);

/** How everyone in a clan does against each other. */
export const CompetitionPage = Html.component({
  name: "CompetitionPage",
  props: Schema.Struct({ route: CompetitionRoute }),
  model: Schema.Null,
  message: Message,
  queries: {
    competition: {
      query: GetCompetition,
      args: ({ props }) =>
        Option.getOrUndefined(
          Option.map(competitionIn(props.route.params), (id) => ({ id })),
        ),
    },
  },
}).make({
  init: () => null,
  update: { RequestedMore: ($) => $.loadMore("competition") },
  head: ({ props, queries }) => {
    const loaded = Option.getOrUndefined(
      AsyncResult.value(queries.competition),
    );
    const competition = loaded?.pages[0];
    const path = AppRoute.Competition.href({ params: props.route.params });
    return sharedHead(
      competition
        ? {
            title: `${competition.title} (${competition.clanName}) | RuneProfile`,
            description: `A competition of the Old School RuneScape clan ${competition.clanName} in ${metricsText(competition.metrics)}. See who gains the most.`,
            path,
          }
        : {
            title: "Competition | RuneProfile",
            description:
              "See who gains the most in a competition of an Old School RuneScape clan.",
            path,
          },
    );
  },
  view: (h) => {
    if (Option.isNone(competitionIn(h.props.route.params))) {
      return CompetitionNotFound(h);
    }
    return AsyncResult.builder(h.queries.competition)
      .onSuccess(({ items, more, pages }) => {
        const [competition] = pages;
        if (!competition) return CompetitionNotFound(h);
        return CompetitionLayout(h, [
          CompetitionView(h, {
            competition,
            listHref: AppRoute.Clan.href({
              params: { name: competition.clanName },
              search: { tab: "competitions" },
            }),
            actions: [],
            ranking: [
              Ranking(h, {
                props: {
                  metrics: competition.metrics,
                  players: items,
                  isProvisional: competition.status === "provisional",
                },
              }),
              MoreButton(h, { more, onClick: Message.RequestedMore() }),
            ],
          }),
          h.p.class("mt-8 text-muted-foreground").children(
            `Are you the owner or staff of ${competition.clanName}? `,
            h.a
              .attr(
                "href",
                AppRoute.ManageCompetition.href({
                  params: h.props.route.params,
                }),
              )
              .class(linkClass)
              .children("Change this competition"),
          ),
        ]);
      })
      .onErrorTag("CompetitionNotFound", () => CompetitionNotFound(h))
      .onFailure((_, failure) => CompetitionFailure(h, failure))
      .orElse(() => CompetitionLayout(h, [LoadingCompetition(h)]));
  },
});
