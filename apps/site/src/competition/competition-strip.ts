import { Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";

import {
  type Leader,
  ListedCompetition,
} from "@runeprofile/contract/site/competitions";
import { listClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { formatAmount } from "@runeprofile/ui/numbers";

import { Now, nowIfKnown } from "../browser/now.ts";
import { AppRoute } from "../routes.ts";
import { byStatus } from "./competition-list.ts";
import { CompetitorName } from "./competitor-name.ts";
import { metricIcon, metricsText, shownMetrics } from "./metrics.ts";
import { timeText } from "./times.ts";

const Place = <M>(h: Html.H<M>, leader: Leader, id: number) =>
  h.li
    .key(leader.username)
    .class("flex min-w-0 items-center gap-x-2.5")
    .children(
      h.span
        .class("shrink-0 font-semibold text-mark tabular-nums")
        .children(`${leader.rank}`),
      CompetitorName(h, leader, { in: `strip-${id}`, class: "text-game" }),
      h.span
        .class("shrink-0 text-muted-foreground tabular-nums max-sm:ml-auto")
        .children(formatAmount(leader.gained ?? 0)),
    );

/** What is going on in a clan, in a row for each. Nothing when nothing is. */
export const CompetitionStrip = Html.component({
  name: "CompetitionStrip",
  props: Schema.Struct({ open: Schema.Array(ListedCompetition) }),
  model: Schema.Null,
  message: Schema.Never,
  reads: { now: nowIfKnown },
})
  .make({
    init: () => null,
    update: ($) => $.model,
    view: (h) => {
      const { now = null } = h.reads;
      const { running } = byStatus(h.props.open, now);
      return h.div.children(
        running.length > 0 &&
          h.ul
            .attr("aria-label", "Running competitions")
            .class(listClass, "mt-4")
            .children(
              running.map((competition) => {
                const { id, title, metrics, leaders } = competition;
                return h.li
                  .key(`${id}`)
                  .class(
                    "flex flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3",
                  )
                  .children(
                    h.div
                      .class(
                        "flex min-w-0 flex-1 basis-60 items-center gap-x-4",
                      )
                      .children(
                        GameIcon(h, {
                          src: metricIcon(shownMetrics(metrics)[0] ?? ""),
                          alt: metricsText(metrics),
                          size: 24,
                          class: "shrink-0",
                        }),
                        h.div.class("min-w-0").children(
                          h.p
                            .class("text-title [overflow-wrap:anywhere]")
                            .children(title),
                          h.p
                            .class("text-xs text-muted-foreground")
                            // As high as it will be.
                            .children(
                              now === null
                                ? "\u00a0"
                                : timeText(competition, now),
                            ),
                        ),
                      ),
                    leaders.length > 0 &&
                      h.ol
                        .key("first")
                        .attr("aria-label", `The first of ${title}`)
                        .class(
                          "flex min-w-0 gap-x-7 gap-y-2 max-sm:w-full max-sm:flex-col",
                        )
                        .children(
                          leaders.map((leader) => Place(h, leader, id)),
                        ),
                    h.a
                      .key("link")
                      .attrs({
                        href: AppRoute.Competition.href({
                          params: { id: `${id}` },
                        }),
                        "aria-label": `Ranking of ${title}`,
                      })
                      .class(linkClass, "font-semibold")
                      .children("Ranking"),
                  );
              }),
            ),
      );
    },
  })
  .pipe(Component.provide([Now]));
