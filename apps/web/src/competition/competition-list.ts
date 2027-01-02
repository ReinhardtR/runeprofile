import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import type {
  Leader,
  ListedCompetition,
} from "@runeprofile/contract/site/competitions";
import { boxClass, listClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { formatDate } from "@runeprofile/ui/dates";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { formatAmount, plural } from "@runeprofile/ui/numbers";

import { CompetitionTimes } from "./competition-times.ts";
import { CompetitorName } from "./competitor-name.ts";
import { MetricIcons } from "./metric-list.ts";
import {
  gainedText,
  metricIcon,
  metricsText,
  shownMetrics,
  unitFor,
} from "./metrics.ts";
import { millisOf, statusNow, timeText } from "./times.ts";

const MOST_ICONS = 5;

interface ListOptions {
  readonly now: number | null;
  readonly hrefOf: (id: string) => string;
  /** What someone does on the page that a running one leads to. */
  readonly action: string;
}

/** Apart by how far they are now, which can be further than when they loaded. */
export const byStatus = (
  competitions: ReadonlyArray<ListedCompetition>,
  now: number | null,
) => {
  const inStatus = (...statuses: ReadonlyArray<ListedCompetition["status"]>) =>
    competitions.filter((competition) =>
      statuses.includes(
        now === null ? competition.status : statusNow(competition, now),
      ),
    );
  return {
    running: inStatus("running"),
    planned: inStatus("planned"),
    ended: inStatus("provisional", "final"),
  };
};

const Place = <M>(
  h: Html.H<M>,
  leader: Leader,
  { id, metrics }: ListedCompetition,
) => {
  const { username, rank, gained } = leader;
  return h.li
    .key(username)
    .class("flex min-h-8.5 items-center gap-x-3")
    .children(
      h.span
        .class("w-4 shrink-0 text-right font-semibold text-mark tabular-nums")
        .children(`${rank}`),
      h.div.class("flex min-w-0 flex-1").children(
        CompetitorName(h, leader, {
          in: `running-${id}`,
          class: "max-w-full text-game-lg",
        }),
      ),
      h.span
        .class("font-semibold whitespace-nowrap tabular-nums")
        .children(
          formatAmount(gained ?? 0),
          h.span
            .class("font-medium text-muted-foreground")
            .children(` ${unitFor(gained ?? 0, metrics)}`),
        ),
    );
};

/** One that is going on, with its first three. */
export const RunningCompetition = <M>(
  h: Html.H<M>,
  competition: ListedCompetition,
  { now, hrefOf, action }: ListOptions,
) => {
  const { id, title, metrics, total, leaders } = competition;
  return h.section
    .key(`${id}`)
    .attr("aria-label", title)
    .class(
      boxClass,
      "grid items-center gap-x-10 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]",
    )
    .children(
      h.div.class("flex flex-col items-start gap-y-2.5").children(
        CompetitionTimes(h, competition, now),
        h.h2.class("text-big [overflow-wrap:anywhere]").children(title),
        h.p.class("flex items-center gap-x-2 text-muted-foreground").children(
          GameIcon(h, {
            src: metricIcon(shownMetrics(metrics)[0] ?? ""),
            alt: "",
            size: 20,
            class: "shrink-0",
          }),
          `${metricsText(metrics)}, ${plural(total, "player")}`,
        ),
        h.a
          .attrs({
            href: hrefOf(`${id}`),
            "aria-label": `${action}: ${title}`,
          })
          .class(buttonClass(), "mt-1.5")
          .children(action),
      ),
      leaders.length > 0
        ? h.ol
            .attr("aria-label", `The first of ${title}`)
            .class("flex flex-col gap-y-2")
            .children(leaders.map((leader) => Place(h, leader, competition)))
        : h.p
            .class("text-muted-foreground")
            .children("Nobody gained anything yet."),
    );
};

const Row = <M, const C extends View.Children<M>>(
  h: Html.H<M>,
  { id, title, metrics, startsAt }: ListedCompetition,
  options: {
    readonly href: string;
    readonly when: string;
    readonly middle: C;
  },
) =>
  h.li
    .key(`${id}`)
    .class(
      "relative grid min-h-row grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-muted/60 md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)_10rem_7.5rem]",
    )
    .children(
      h.a
        .attrs({
          href: options.href,
          // A clan can have the same one each week.
          "aria-label": `${title}, ${formatDate(startsAt)}`,
        })
        // Also for a click next to the title.
        .class(
          "text-title [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline",
        )
        .children(title),
      h.div
        .class(
          "flex min-w-0 flex-wrap items-center gap-x-2.5 text-muted-foreground max-md:col-span-2 max-md:row-start-2",
        )
        .children(options.middle),
      h.span
        .class(
          "text-muted-foreground empty:hidden max-md:col-span-2 max-md:row-start-3",
        )
        .children(options.when),
      h.div
        .class(
          "relative justify-self-end max-md:col-start-2 max-md:row-start-1 md:col-start-4",
        )
        .children(MetricIcons(h, metrics, MOST_ICONS)),
    );

export const PlannedList = <M>(
  h: Html.H<M>,
  competitions: ReadonlyArray<ListedCompetition>,
  { now, hrefOf }: ListOptions,
) =>
  h.ul.class(listClass).children(
    competitions.map((competition) =>
      Row(h, competition, {
        href: hrefOf(`${competition.id}`),
        when: "",
        middle: [
          h.span.children(now === null ? "\u00a0" : timeText(competition, now)),
        ],
      }),
    ),
  );

/** Who won it, or who still can while the results aren't final. */
const Winner = <M>(h: Html.H<M>, competition: ListedCompetition) => {
  const { id, leaders, metrics, status } = competition;
  const [winner, second, third] = leaders.filter(({ rank }) => rank === 1);
  if (!winner) return ["Nobody gained anything"];
  const others = third
    ? "and others "
    : second
      ? `and ${second.username} `
      : "";
  const text = gainedText(winner.gained ?? 0, metrics);
  return [
    CompetitorName(h, winner, {
      in: `winner-${id}`,
      class: "max-w-full text-game",
    }),
    h.span.children(
      status === "final"
        ? `${others}won with ${text}`
        : `${others}${text} so far`,
    ),
  ];
};

const WEEK = 7 * 24 * 60 * 60_000;

export const EndedList = <M>(
  h: Html.H<M>,
  competitions: ReadonlyArray<ListedCompetition>,
  { now, hrefOf }: ListOptions,
) =>
  h.ul.class(listClass).children(
    competitions.map((competition) => {
      const { id, endsAt } = competition;
      const isLongAgo = now === null || now - millisOf(endsAt) >= WEEK;
      return Row(h, competition, {
        href: hrefOf(`${id}`),
        when: isLongAgo ? formatDate(endsAt) : timeText(competition, now),
        middle: Winner(h, competition),
      });
    }),
  );
