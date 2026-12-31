import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { MAX_SKILL_LEVEL } from "@runeprofile/runescape/skills";

import type { ItemAtlasResult } from "../api/item-atlas.ts";
import { CLOG_RANKS } from "../collection-log/ranks.ts";
import {
  formatAmount,
  formatAverage,
  formatNumber,
} from "../format/numbers.ts";
import { ICON_SIZE } from "./chart-shape.ts";
import { Chart, type ChartDot, type ChartIcon } from "./chart.ts";
import {
  type DayRange,
  formatDay,
  formatFullDay,
  formatLongDay,
  isWithin,
} from "./days.ts";
import { Levels } from "./lists.ts";
import { byRarity, isInSection } from "./log.ts";
import { Message } from "./messages.ts";
import {
  EventPicture,
  Picture,
  SeriesIcon,
  SmallItem,
  logPicture,
} from "./pictures.ts";
import { type Progress, nextLevelOf } from "./progress.ts";
import {
  ALL,
  type Series,
  backlogIn,
  gainIn,
  isKnown,
  levelsIn,
  summaryOf,
  totalAt,
} from "./series.ts";

type H = Html.H<Message>;

const ALL_BUTTONS = {
  xp: "Show all skills",
  kills: "Show all bosses",
  log: "Show the whole log",
};

interface GraphOptions {
  readonly progress: Progress;
  readonly series: Series;
  readonly period: DayRange;
  /** The days picked in it, or else the whole period. */
  readonly range: DayRange;
  readonly latest: DayRange;
  readonly selection: DayRange | null;
  readonly atlas: ItemAtlasResult;
}

export const Graph = (h: H, options: GraphOptions) => {
  const { progress, series, period, range, selection, atlas } = options;
  const known = isKnown(series, range);
  return h.div.class("p-4 sm:p-5").children(
    h.div.class("mb-3.5 flex items-center justify-between gap-x-4").children(
      h.h2
        .class("flex min-w-0 items-center gap-x-2.5 font-semibold")
        .children(
          SeriesIcon(h, { series, atlas, size: 34 }),
          h.span.class("truncate").children(series.label),
        ),
      h.div.class("flex shrink-0 items-center gap-x-4").children(
        series.id !== ALL &&
          h.button
            .attr("type", "button")
            .on("click", Message.PickedSeries({ id: ALL }))
            .class(
              "cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground",
            )
            .children(ALL_BUTTONS[series.kind]),
        h.span
          .class("text-2xl font-bold tracking-tight")
          .children(known ? `+${formatAmount(gainIn(series, range))}` : "–"),
      ),
    ),
    known && Stats(h, options),
    hasChanges(series, period)
      ? Chart(h, {
          series,
          range: chartRange(series, period),
          icons: iconsOf(h, progress, series, atlas),
          dots: dotsOf(h, progress, series),
          notesOf: (range) => notesOf(progress, series, range),
          selection,
        })
      : h.p
          .class("py-7 text-sm text-muted-foreground")
          .children(emptyText(progress, series, period)),
  );
};

const hasChanges = (series: Series, period: DayRange) =>
  isKnown(series, period) &&
  gainIn(series, period) + backlogIn(series, period) > 0;

/** Without the empty part before tracking started, unless little is left. */
const chartRange = (series: Series, { from, to }: DayRange): DayRange => ({
  from: Math.max(from, Math.min(series.since ?? from, to - 6)),
  to,
});

const NOTHING = {
  xp: "No XP gained",
  kills: "No kills",
  log: "No new slots",
};

export const emptyText = (
  { trackedSince, today }: Pick<Progress, "trackedSince" | "today">,
  series: Series,
  period: DayRange,
) => {
  if (series.since === null) {
    return series.kind === "log"
      ? "Nothing here yet. New slots show up after opening the collection log in the game, with the plugin on."
      : "Nothing here yet.";
  }
  if (isKnown(series, period)) {
    const last = Math.max(
      ...[...series.gains, ...series.backlog]
        .map(([day]) => day)
        .filter((day) => day < period.from),
    );
    const nothing = `${NOTHING[series.kind]} in these days.`;
    return last > 0
      ? `${nothing} The last before was on ${formatFullDay(last)}.`
      : nothing;
  }
  if (series.kind === "log" || trackedSince === null) {
    return "Not tracked yet.";
  }
  return trackedSince >= today
    ? "Tracking started today. Gains show up here from tomorrow."
    : `XP and kills are only tracked since ${formatLongDay(trackedSince)}.`;
};

const ACTIVE_LABELS = {
  xp: "Days played",
  kills: "Days with a kill",
  log: "Days with a new slot",
};

const Stats = (h: H, options: GraphOptions) => {
  const { progress, series, range, latest } = options;
  const { total, perDay, best, activeDays, days } = summaryOf(series, range);
  const isSkill = series.kind === "xp" && series.id !== ALL;
  const isLog = series.kind === "log";
  const next = isSkill ? nextLevelOf(series, progress, latest) : undefined;
  const nextRank =
    isLog && series.id === ALL
      ? CLOG_RANKS.find(({ slots }) => slots > total)
      : undefined;
  const aside = (text: string) =>
    h.span.class("font-normal text-muted-foreground").children(text);
  const stat = (label: string, value: View.Input<Message, never>) =>
    h.div
      .key(label)
      .children(
        h.dt.class("text-xs text-muted-foreground").children(label),
        h.dd.class("font-semibold").children(value),
      );

  return h.dl
    .class("mb-5 flex flex-wrap gap-x-8 gap-y-2.5 text-sm")
    .children(
      isSkill && stat("Level", Levels(h, levelsIn(series, range))),
      isLog
        ? stat("Slots", [
            `${formatNumber(total)} `,
            aside(`of ${formatNumber(series.max ?? total)}`),
          ])
        : stat(
            series.kind === "xp" ? "XP in total" : "Kills in total",
            total >= 1e6 ? formatAmount(total) : formatNumber(total),
          ),
      range.from !== range.to && [
        isLog
          ? stat("A week", formatAverage(perDay * 7))
          : stat("A day", formatAverage(perDay)),
        best &&
          stat("Best day", [
            `+${formatAmount(best[1])} `,
            aside(`on ${formatDay(best[0])}`),
          ]),
        stat(
          isSkill ? "Days trained" : ACTIVE_LABELS[series.kind],
          `${activeDays} of ${days}`,
        ),
      ],
      next &&
        stat(
          next.level === MAX_SKILL_LEVEL ? "Level 99" : `Level ${next.level}`,
          next.text,
        ),
      nextRank &&
        stat(
          "Next rank",
          h.span
            .class("flex items-center gap-x-1.5")
            .children(
              Picture(h, { src: logPicture(nextRank.slots), size: 16 }),
              `${formatNumber(nextRank.slots - total)} to go`,
            ),
        ),
    );
};

/** Below this, an event isn't worth a place above the graph. */
const MIN_ICON_WEIGHT = 10;

const iconsOf = (
  h: H,
  { events, log }: Progress,
  series: Series,
  atlas: ItemAtlasResult,
): ReadonlyArray<ChartIcon> => {
  if (series.kind === "log") {
    return log.newSlots
      .filter((slot) => isInSection(slot, series.id))
      .map(({ itemId, day, oneIn, name }) => ({
        key: `${itemId}`,
        day,
        weight: oneIn ?? 0,
        label: name,
        icon: SmallItem(h, { atlas, itemId, size: ICON_SIZE }),
      }));
  }
  if (series.id !== ALL) return [];
  const other = series.kind === "xp" ? "kills" : "milestone";
  return events
    .filter(({ group, weight }) => weight >= MIN_ICON_WEIGHT && group !== other)
    .map(({ key, day, weight, text, icon }) => ({
      key,
      day,
      weight,
      label: text,
      icon: EventPicture(h, { icon, atlas, size: ICON_SIZE }),
    }));
};

const dayReached = (series: Series, total: number) =>
  series.total < total
    ? undefined
    : [...series.gains, ...series.backlog]
        .map(([day]) => day)
        .sort((a, b) => a - b)
        .find((day) => totalAt(series, day) >= total);

/** Levels and kill counts on the line of a skill or boss, ranks on the log's. */
const dotsOf = (
  h: H,
  { events }: Progress,
  series: Series,
): ReadonlyArray<ChartDot> => {
  if (series.kind === "log") {
    if (series.id !== ALL) return [];
    return CLOG_RANKS.slice(1).flatMap(({ name, slots }) => {
      const day = dayReached(series, slots);
      const label = Picture(h, { src: logPicture(slots), size: 18 });
      return day === undefined
        ? []
        : [{ key: name, day, weight: slots, label }];
    });
  }
  return events.flatMap(({ key, day, about }) =>
    about?.id === series.id
      ? [
          {
            key,
            day,
            // Where they are close to each other, the highest.
            weight: about.reached,
            label: formatAmount(about.reached),
          },
        ]
      : [],
  );
};

const MAX_NOTES = 5;

/** What happened on some days. */
export const notesOf = (
  { events, log }: Pick<Progress, "events" | "log">,
  series: Series,
  range: DayRange,
): ReadonlyArray<string> => {
  const other = series.kind === "xp" ? "kills" : "milestone";
  const texts =
    series.kind === "log"
      ? log.newSlots
          .filter(
            (slot) => isWithin(slot, range) && isInSection(slot, series.id),
          )
          .sort(byRarity)
          .map(({ name }) => name)
      : events
          .filter(
            (event) =>
              isWithin(event, range) &&
              (series.id === ALL
                ? event.weight >= 40 && event.group !== other
                : event.about?.id === series.id),
          )
          .sort((a, b) => b.weight - a.weight)
          .map(({ text }) => text);
  // The same drop can come twice.
  return [...new Set(texts)].slice(0, MAX_NOTES);
};
