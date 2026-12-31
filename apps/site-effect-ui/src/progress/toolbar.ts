import { Struct } from "effect";
import type { Html } from "effect/ui/html";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from "../components/icons.ts";
import { AppRoute } from "../routes.ts";
import {
  type DayRange,
  formatFullDay,
  formatLongDay,
  formatMonth,
  formatRange,
} from "./days.ts";
import { Message } from "./messages.ts";
import { PERIODS, type PeriodKind, periodOf } from "./periods.ts";
import { type Progress, lateGainIn } from "./progress.ts";

type H = Html.H<Message>;

const TAB_CLASS =
  "-mb-px border-b-2 border-transparent pb-3 font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground";

export const Toolbar = (
  h: H,
  options: {
    readonly username: string;
    readonly progress: Progress;
    readonly kind: PeriodKind;
    readonly stepsBack: number;
    readonly selection: DayRange | null;
  },
) => {
  const { username, progress, kind, stepsBack, selection } = options;
  const hasEarlier =
    periodOf(progress, kind, stepsBack + 1).to >= progress.firstDay;
  const step = (label: string, steps: number, isDisabled: boolean) =>
    kind !== "all" &&
    h.button
      .attrs({ type: "button", "aria-label": label })
      .disabled(isDisabled)
      .on("click", Message.Stepped({ steps }))
      .class(
        "flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-white/[0.07] hover:text-foreground disabled:cursor-default disabled:bg-transparent disabled:opacity-25",
      )
      .children(
        (steps > 0 ? ChevronLeftIcon : ChevronRightIcon)(h).class("size-4"),
      );

  return h.div
    .class(
      "mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b",
    )
    .children(
      h.nav.class("flex gap-x-6").children(
        h.a
          .attr("href", AppRoute.Profile.href({ params: { username } }))
          .class(TAB_CLASS)
          .children("Profile"),
        h.span
          .attr("aria-current", "page")
          .class(TAB_CLASS)
          .children("Progress"),
      ),
      h.div
        .class("flex flex-wrap items-center gap-x-3.5 gap-y-1 pb-2")
        .children(
          selection &&
            h.button
              .attrs({
                type: "button",
                "aria-label": "Show the whole period again",
              })
              .on("click", Message.ClearedDays())
              .class(
                "flex cursor-pointer items-center gap-x-1.5 rounded-md bg-secondary-foreground px-2.5 py-1.5 text-xs font-semibold text-background",
              )
              .children(formatRange(selection), CloseIcon(h).class("size-3.5")),
          h.div.class("flex").children(
            Struct.keys(PERIODS).map((key) =>
              h.button
                .key(key)
                .attrs({ type: "button", "aria-pressed": `${key === kind}` })
                .on(
                  "click",
                  Message.PickedPeriod({
                    period: key === "month" ? undefined : key,
                  }),
                )
                .class(
                  "cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground aria-pressed:bg-secondary aria-pressed:text-secondary-foreground",
                )
                .children(PERIODS[key].label),
            ),
          ),
          h.div
            .class("flex items-center text-[13px] font-medium")
            .children(
              step("Earlier", 1, !hasEarlier),
              h.span
                .class("min-w-32 text-center")
                .children(nameOf(progress, kind, stepsBack)),
              step("Later", -1, stepsBack === 0),
            ),
        ),
    );
};

const nameOf = (progress: Progress, kind: PeriodKind, stepsBack: number) => {
  const period = periodOf(progress, kind, stepsBack);
  if (kind === "all") return `Since ${formatMonth(period.from)}`;
  if (kind === "year") {
    return stepsBack === 0
      ? "Last 12 months"
      : `${formatFullDay(period.from)} – ${formatFullDay(period.to)}`;
  }
  return stepsBack === 0
    ? `Last ${PERIODS[kind].days} days`
    : formatRange(period);
};

/** Says when the numbers of a period can't be taken as they are. */
export const TrackingNote = (h: H, progress: Progress, period: DayRange) => {
  const { trackedSince, firstDay } = progress;
  const late = lateGainIn(progress, period);
  const isPartial = trackedSince !== null && trackedSince > period.from;
  const notes = [
    isPartial &&
      `XP and kills are tracked since ${formatLongDay(trackedSince)}.`,
    isPartial &&
      firstDay < trackedSince &&
      `Levels, drops and the collection log go back to ${formatMonth(firstDay)}.`,
    late &&
      `The XP and kills of ${formatFullDay(late.day)} can be from any time since ${formatFullDay(late.before)}: there was no update with new XP in between.`,
  ].filter(Boolean);
  return (
    notes.length > 0 &&
    h.p
      .class("mb-4 text-[13px] text-muted-foreground")
      .children(notes.join(" "))
  );
};
