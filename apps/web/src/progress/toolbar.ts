import { Struct } from "effect";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";
import { ChoiceRow } from "@runeprofile/ui/choice-row";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from "@runeprofile/ui/icons";
import { tabClass, tabsClass } from "@runeprofile/ui/tabs";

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
      .class(buttonClass({ variant: "ghost", size: "smallIcon" }))
      .children(
        (steps > 0 ? ChevronLeftIcon : ChevronRightIcon)(h).class("size-4"),
      );

  return h.div
    .class(
      "mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:border-b",
    )
    .children(
      h.nav.class(tabsClass, "max-sm:w-full sm:border-b-0").children(
        h.a
          .attr("href", AppRoute.Profile.href({ params: { username } }))
          .class(tabClass)
          .children("Profile"),
        h.span
          .attr("aria-current", "page")
          .class(tabClass)
          .children("Progress"),
      ),
      h.div.class("flex flex-wrap items-center gap-x-3 gap-y-1").children(
        selection &&
          h.button
            .attrs({
              type: "button",
              "aria-label": "Show the whole period again",
            })
            .on("click", Message.ClearedDays())
            .class(
              "flex h-control-small items-center gap-1.5 rounded-control bg-mark px-2.5 text-xs font-semibold text-mark-foreground",
            )
            .children(formatRange(selection), CloseIcon(h).class("size-3.5")),
        ChoiceRow(h, {
          label: "Period",
          choices: Struct.keys(PERIODS).map((key) => ({
            label: PERIODS[key].label,
            isPicked: key === kind,
            onPick: Message.PickedPeriod({
              period: key === "month" ? undefined : key,
            }),
          })),
        }),
        h.div
          .class("flex items-center font-medium")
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
    h.p.class("mb-4 text-muted-foreground").children(notes.join(" "))
  );
};
