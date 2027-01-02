import type { Html } from "effect/ui/html";

import { formatAmount, formatNumber, plural } from "@runeprofile/ui/numbers";

import { type DayRange, formatRange } from "./days.ts";
import { Message } from "./messages.ts";
import { KILLS_ICON, Picture, XP_ICON, logPicture } from "./pictures.ts";
import type { Progress } from "./progress.ts";
import type { ProgressSearch } from "./search.ts";
import {
  type Series,
  gainIn,
  isKnown,
  levelsIn,
  topOf,
  totalAt,
} from "./series.ts";

type H = Html.H<Message>;

/** What came in of each kind. Picks what the rest of the page is about. */
export const Totals = (
  h: H,
  options: {
    readonly progress: Progress;
    readonly range: DayRange;
    /** The period before, to compare with. */
    readonly previous: DayRange | null;
    readonly view: ProgressSearch["view"];
  },
) => {
  const { progress, range, previous } = options;
  const { xp, kills, log, skills, bosses } = progress;
  const levels = skills.reduce((sum, skill) => {
    const { before, after } = levelsIn(skill, range);
    return sum + after - before;
  }, 0);

  const total = (option: {
    readonly view?: ProgressSearch["view"];
    readonly title: string;
    readonly icon: string | undefined;
    readonly series: Series;
    readonly detail: string;
  }) => {
    const { view, title, icon, series, detail } = option;
    const known = isKnown(series, range);
    return h.button
      .attrs({ type: "button", "aria-pressed": `${view === options.view}` })
      .on("click", Message.PickedView({ view }))
      .class(
        "flex min-w-0 flex-col items-start gap-x-3.5 gap-y-2 border-t-2 border-t-transparent p-3 text-left -outline-offset-2 hover:bg-muted/50 aria-pressed:border-t-mark aria-pressed:bg-muted md:flex-row md:items-center md:px-5 md:py-3.5",
      )
      .children(
        Picture(h, { src: icon, size: 32, class: "max-md:!size-6" }),
        h.span
          .class("min-w-0")
          .children(
            h.span
              .class("block text-xs font-semibold text-number-label")
              .children(title),
            h.span
              .class("block text-title text-number md:text-big")
              .children(
                known ? `+${formatAmount(gainIn(series, range))}` : "–",
              ),
            h.span
              .class("block text-xs text-muted-foreground")
              .children(
                known && previous && Change(h, { series, range, previous }),
                known ? detail : "not tracked yet",
              ),
          ),
      );
  };

  return h.div.class("grid grid-cols-3 divide-x border-b").children(
    total({
      title: "XP gained",
      icon: XP_ICON,
      series: xp,
      detail: plural(levels, "level"),
    }),
    total({
      view: "kills",
      title: "Boss kills",
      icon: KILLS_ICON,
      series: kills,
      detail: plural(topOf(bosses, range).length, "boss", "bosses"),
    }),
    total({
      view: "log",
      title: "Collection log",
      icon: logPicture(log.all.total),
      series: log.all,
      detail: `${formatNumber(totalAt(log.all, range.to))} of ${formatNumber(log.all.max ?? 0)} slots`,
    }),
  );
};

const MAX_CHANGE = 999;

/** Compared with the period before, when all of that was tracked. */
const Change = (
  h: H,
  options: {
    readonly series: Series;
    readonly range: DayRange;
    readonly previous: DayRange;
  },
) => {
  const { series, range, previous } = options;
  if (series.since === null || previous.from < series.since) return undefined;
  const before = gainIn(series, previous);
  const change = Math.round((gainIn(series, range) / before - 1) * 100);
  if (before === 0 || change > MAX_CHANGE) return undefined;
  return h.span
    .attr("title", `${formatRange(previous)}: +${formatAmount(before)}`)
    .class("max-md:block")
    .children(
      h.span
        .class(change > 0 && "text-success")
        .children(
          change === 0
            ? "same as before"
            : `${change > 0 ? "▲" : "▼"} ${Math.abs(change)}%`,
        ),
      h.span.class("max-md:hidden").children(" · "),
    );
};
