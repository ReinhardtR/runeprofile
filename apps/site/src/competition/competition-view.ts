import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type { CompetitionPage } from "@runeprofile/contract/site/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { linkClass } from "@runeprofile/ui/button";
import { UsersIcon } from "@runeprofile/ui/icons";
import { Note } from "@runeprofile/ui/note";
import { Nothing } from "@runeprofile/ui/nothing";
import { formatAmount, formatNumber } from "@runeprofile/ui/numbers";

import { CompetitionTimes } from "./competition-times.ts";
import { MetricList } from "./metric-list.ts";
import { unitOf } from "./metrics.ts";

const Total = <M>(h: Html.H<M>, label: string, value: string) =>
  h.div
    .key(label)
    .children(
      h.dt.class("text-xs text-muted-foreground").children(label),
      h.dd.class("mt-0.5 text-big text-number tabular-nums").children(value),
    );

const Totals = <M>(h: Html.H<M>, competition: CompetitionPage) => {
  const { metrics, total, totalGained } = competition;
  return h.dl
    .class("flex flex-wrap gap-x-10 gap-y-3")
    .children(
      Total(h, `Total ${unitOf(metrics)}`, formatAmount(totalGained)),
      Total(h, "Players", formatNumber(total)),
    );
};

/** Who doesn't count, and what they can still do about it. */
const unknownText = ({ unknown, status }: CompetitionPage) => {
  const players =
    unknown === 1 ? "one player" : `${formatNumber(unknown)} players`;
  return status === "running"
    ? `We have no numbers of ${players} yet. They count once they play with the RuneProfile plugin, or once we find them on the hiscores.`
    : `We have no numbers of ${players}.`;
};

/** All of a competition but its ranking, which is given. */
export const CompetitionView = <
  M,
  Actions extends View.Children<M>,
  Ranking extends View.Children<M>,
>(
  h: Html.H<M>,
  options: {
    readonly competition: CompetitionPage;
    /** The list that this one is in. */
    readonly listHref: string;
    /** What staff can do with it. */
    readonly actions: Actions;
    readonly ranking: Ranking;
  },
) => {
  const { competition, listHref, actions, ranking } = options;
  const { clanName, title, metrics, startsAt, endsAt, status, unknown } =
    competition;
  const isPlanned = status === "planned";
  return h.div.class("flex flex-col gap-y-5").children(
    h.header
      .class("flex flex-wrap items-start justify-between gap-x-6 gap-y-3")
      .children(
        h.div
          .class("flex min-w-0 flex-col gap-y-1")
          .children(
            h.a
              .attr("href", listHref)
              .class(linkClass, "w-fit font-semibold")
              .children(`${clanName} competitions`),
            h.h1
              .class("text-page text-mark [overflow-wrap:anywhere]")
              .children(title),
          ),
        actions,
      ),
    h.section
      .attr("aria-label", "About this competition")
      .class(boxClass, "flex flex-col gap-y-4")
      .children(
        CompetitionTimes(h, {
          props: { startsAt, endsAt, status },
        }),
        MetricList(h, metrics),
        !isPlanned && Totals(h, competition),
      ),
    status === "provisional" &&
      Note(h, {
        variant: "info",
        children:
          "The competition is over. We still check the results with the hiscores, so they can change for up to a day.",
      }),
    !isPlanned &&
      unknown > 0 &&
      h.p.class("text-muted-foreground").children(unknownText(competition)),
    isPlanned
      ? h.div.class(boxClass).children(
          Nothing(h, "It hasn't started yet", {
            icon: UsersIcon,
            hint: `Everyone in ${clanName} takes part. Nobody has to sign up.`,
          }),
        )
      : ranking,
  );
};
