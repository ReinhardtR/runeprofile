import { Array, Effect, Option, Schema } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html, HtmlCommand } from "effect/ui/html";

import {
  type DayRange,
  dayOfMonth,
  formatFullRange,
  isSameRange,
  monthName,
  weekdayOf,
} from "./days.ts";
import { Section } from "./lists.ts";
import { type NewSlot, byRarity } from "./log.ts";
import { Message as PageMessage } from "./messages.ts";

const WEEKS = 53;
const MAX_NAMES = 6;

/** By how many new slots a day at least has. */
const SHADES = [
  { least: 7, class: "bg-[#b3b5ff]" },
  { least: 4, class: "bg-[#6d71e6]" },
  { least: 2, class: "bg-[#46489a]" },
  { least: 1, class: "bg-[#2b2b52]" },
];
const shadeOf = (count: number) =>
  SHADES.find(({ least }) => count >= least)?.class ?? "bg-white/[0.045]";

const Frame = Html.ref("Frame", "div");
const Cell = Html.ref("Cell", "button");
const EmptyCell = Html.ref("EmptyCell", "span");

const Corner = Schema.Struct({ x: Schema.Finite, y: Schema.Finite });

const Message = UiSchema.TaggedEnum({
  Pointed: { day: Schema.Int, isEmpty: Schema.Boolean },
  MeasuredFrame: { corner: Corner, width: Schema.Finite },
  MeasuredCell: { day: Schema.Int, corner: Corner },
  Left: {},
});

/** The last weeks matter most, and on a phone not all of them fit. */
const ScrollToEnd = Mount.make("ScrollToEnd", {}, (element: HTMLElement) =>
  Effect.sync(() => {
    element.scrollLeft = element.scrollWidth;
  }).pipe(Effect.andThen(Effect.never)),
);

/** Keeps which day is pointed at, and where that is. */
const PointedDay = Html.component({
  name: "PointedDay",
  model: Schema.Struct({
    pointed: Schema.NullOr(Schema.Int),
    frame: Schema.Struct({ corner: Corner, width: Schema.Finite }),
    /** The bottom left of a day, on the screen. */
    cell: Schema.NullOr(Schema.Struct({ day: Schema.Int, corner: Corner })),
  }),
  message: Message,
  restore: false,
}).make({
  init: () => ({
    pointed: null,
    frame: { corner: { x: 0, y: 0 }, width: 0 },
    cell: null,
  }),
  update: {
    Pointed: ($, { day, isEmpty }) => {
      const located = Option.match({
        onNone: () => Message.Left(),
        onSome: ({ left, bottom }: Html.Rect) =>
          Message.MeasuredCell({ day, corner: { x: left, y: bottom } }),
      });
      return $.evolve({ pointed: day }).run(
        HtmlCommand.measure(Frame, (rect) =>
          Option.match(rect, {
            onNone: () => Message.Left(),
            onSome: ({ left, top, width }) =>
              Message.MeasuredFrame({ corner: { x: left, y: top }, width }),
          }),
        ),
        isEmpty
          ? HtmlCommand.measure(EmptyCell.at(day), located)
          : HtmlCommand.measure(Cell.at(day), located),
      );
    },
    MeasuredFrame: ($, frame) =>
      $.evolve({ frame: { corner: frame.corner, width: frame.width } }),
    MeasuredCell: ($, { day, corner }) => $.evolve({ cell: { day, corner } }),
    Left: ($) => $.evolve({ pointed: null }),
  },
  parts: (p, { pointed, frame, cell }) => ({
    shown:
      cell && cell.day === pointed
        ? {
            day: cell.day,
            x: cell.corner.x - frame.corner.x,
            y: cell.corner.y - frame.corner.y,
            isOnRight: cell.corner.x - frame.corner.x > frame.width / 2,
          }
        : undefined,
    frame: p.part("div", (div) =>
      div.ref(Frame).on("pointerleave", Message.Left()),
    ),
    scroller: p.part("div", (div) =>
      div.onMount(ScrollToEnd()).on("scroll", Message.Left()),
    ),
    emptyCell: p.part("span", (span, day: number) =>
      span
        .ref(EmptyCell.at(day))
        .on("pointerenter", ({ pointerType }) =>
          pointerType === "mouse"
            ? Message.Pointed({ day, isEmpty: true })
            : undefined,
        ),
    ),
    cell: p.part("button", (button, day: number) =>
      button
        .ref(Cell.at(day))
        .on("pointerenter", ({ pointerType }) =>
          pointerType === "mouse"
            ? Message.Pointed({ day, isEmpty: false })
            : undefined,
        )
        .on("focus", ({ focusVisible }) =>
          focusVisible ? Message.Pointed({ day, isEmpty: false }) : undefined,
        )
        .on("blur", Message.Left()),
    ),
  }),
});

/** The last year, a column for each week from Monday. */
export const Calendar = (
  h: Html.H<PageMessage>,
  options: {
    readonly newSlots: ReadonlyArray<NewSlot>;
    readonly today: number;
    /** Nothing is known of the days before. */
    readonly firstDay: number;
    readonly selection: DayRange | null;
  },
) => {
  const { newSlots, today, firstDay, selection } = options;
  const byDay = Map.groupBy(newSlots, ({ day }) => day);
  const thisMonday = today - ((weekdayOf(today) + 6) % 7);
  const mondays = Array.makeBy(
    WEEKS,
    (week) => thisMonday - (WEEKS - 1 - week) * 7,
  );

  return Section(h, {
    title: "Every day of the last year",
    children: h.div.children(
      PointedDay(h, {
        key: "calendar",
        view: ({ shown, frame, scroller, cell, emptyCell }) => {
          const Day = (day: number) => {
            const key = `${day}`;
            if (day > today) return h.span.key(key).class("aspect-square");
            const count = byDay.get(day)?.length ?? 0;
            const range = { from: day, to: day };
            const isSelected = isSameRange(selection, range);
            const look = [
              "aspect-square rounded-[3px] hover:outline hover:outline-foreground",
              shadeOf(count),
              day < firstDay && "opacity-40",
              isSelected && "outline-2 outline-secondary-foreground",
            ];
            if (count === 0) {
              return emptyCell(h.span, day)
                .key(key)
                .class(...look);
            }
            return cell(h.button, day)
              .key(key)
              .attrs({
                type: "button",
                "aria-label": `${formatFullRange(range)}: ${count} new`,
                "aria-pressed": `${isSelected}`,
              })
              .on("click", PageMessage.PickedCalendarDay({ day }))
              .class(...look, "cursor-pointer");
          };

          return frame(h.div)
            .class("relative")
            .children(
              scroller(h.div)
                .class("overflow-x-auto pb-1 [scrollbar-width:thin]")
                .children(
                  h.div
                    .class(
                      "grid grid-flow-col gap-[3px] text-xs text-muted-foreground",
                    )
                    .style({
                      gridTemplateColumns: `28px repeat(${WEEKS}, minmax(11px, 1fr))`,
                      gridTemplateRows: "16px repeat(7, auto)",
                    })
                    .children(
                      h.span,
                      ["Mon", "", "Wed", "", "Fri", "", ""].map((name, index) =>
                        h.span
                          .key(`${index}`)
                          .class("flex items-center leading-none")
                          .children(name),
                      ),
                      mondays.flatMap((monday, week) => [
                        h.span
                          .key(`month ${monday}`)
                          .class("w-0 whitespace-nowrap leading-none")
                          .children(
                            dayOfMonth(monday) <= 7 &&
                              week < WEEKS - 1 &&
                              monthName(monday),
                          ),
                        ...Array.makeBy(7, (index) => Day(monday + index)),
                      ]),
                    ),
                ),
              shown &&
                Tip(h, {
                  ...shown,
                  slots: byDay.get(shown.day) ?? [],
                  isTracked: shown.day >= firstDay,
                }),
            );
        },
      }),
      h.p
        .class(
          "mt-3 flex items-center justify-end gap-x-1 text-xs text-muted-foreground",
        )
        .children(
          "1",
          SHADES.toReversed().map((shade) =>
            h.span
              .key(`${shade.least}`)
              .class("size-[11px] rounded-[2px]", shade.class),
          ),
          "7 or more",
        ),
    ),
  });
};

const Tip = (
  h: Html.H<PageMessage>,
  options: {
    readonly day: number;
    readonly x: number;
    readonly y: number;
    readonly isOnRight: boolean;
    readonly slots: ReadonlyArray<NewSlot>;
    readonly isTracked: boolean;
  },
) => {
  const { day, x, y, isOnRight, isTracked } = options;
  const slots = options.slots.toSorted(byRarity);
  return h.div
    .class(
      "pointer-events-none absolute z-10 w-max max-w-60 rounded-md border bg-background px-3 py-2 text-xs shadow-lg",
    )
    .style({
      top: `${y + 6}px`,
      ...(isOnRight
        ? { right: `calc(100% - ${x + 14}px)` }
        : { left: `${x}px` }),
    })
    .children(
      h.p
        .class("font-medium")
        .children(formatFullRange({ from: day, to: day })),
      slots.length > 0
        ? h.p
            .class("font-semibold text-secondary-foreground")
            .children(`+${slots.length} new`)
        : h.p
            .class("text-muted-foreground")
            .children(isTracked ? "Nothing new" : "Not tracked yet"),
      slots
        .slice(0, MAX_NAMES)
        .map(({ itemId, name }) => h.p.key(`${itemId}`).children(name)),
      slots.length > MAX_NAMES &&
        h.p
          .class("text-muted-foreground")
          .children(`and ${slots.length - MAX_NAMES} more`),
    );
};
