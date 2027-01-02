import { Option, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { linkClass } from "@runeprofile/ui/button";

import { Now } from "../browser/now.ts";
import { GetClanMembers, GetMembersWithoutProfile } from "../clan/queries.ts";
import { MoreButton } from "../components/more-button.ts";
import { sharedHead } from "../layout/head.ts";
import { Hint, NotFound } from "../layout/not-found.ts";
import { pageFailureFor } from "../layout/page-failure.ts";
import { AppRoute, CompetitionRoute } from "../routes.ts";
import { playerModels } from "../scene/preload-player.ts";
import { BetaTag } from "./beta-tag.ts";
import { CompetitionHero } from "./competition-hero.ts";
import { CompetitionLayout, LoadingCompetition } from "./competition-layout.ts";
import { Countdown } from "./countdown.ts";
import { metricsText } from "./metrics.ts";
import { Participants } from "./participants.ts";
import { GetCompetition, competitionIn } from "./queries.ts";
import { Ranking } from "./ranking.ts";
import { Results } from "./results.ts";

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
})
  .make({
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
          const { clanName, title, status } = competition;
          const isPlanned = status === "planned";
          return CompetitionLayout(h, [
            h.div.class("flex flex-col gap-y-5").children(
              h.header.class("flex flex-col gap-y-1").children(
                h.div.class("flex items-center gap-2").children(
                  h.a
                    .attr(
                      "href",
                      AppRoute.Clan.href({
                        params: { name: clanName },
                        search: { tab: "competitions" },
                      }),
                    )
                    .class(linkClass, "font-semibold")
                    .children(`${clanName} competitions`),
                  BetaTag(h),
                ),
                isPlanned &&
                  h.h1
                    .class("text-page text-mark [overflow-wrap:anywhere]")
                    .children(title),
              ),
              isPlanned
                ? [
                    Countdown(h, { props: { competition } }),
                    Participants(h, { props: { clanName } }),
                  ]
                : [
                    CompetitionHero(h, { props: { competition } }),
                    Results(h, competition, [
                      Ranking(h, {
                        props: {
                          metrics: competition.metrics,
                          players: items,
                          isProvisional: status === "provisional",
                        },
                      }),
                      MoreButton(h, { more, onClick: Message.RequestedMore() }),
                    ]),
                  ],
            ),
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
  })
  .pipe(
    Component.provide([
      Now,
      GetClanMembers.layer,
      GetMembersWithoutProfile.layer,
      playerModels,
    ]),
  );
