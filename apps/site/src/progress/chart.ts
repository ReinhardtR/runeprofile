import { Option, Schema, type Scope } from "effect";
import { Mount, UiSchema, type View } from "effect/ui";
import { Html, HtmlCommand, HtmlMount } from "effect/ui/html";

import { formatAmount, formatNumber } from "../format/numbers.ts";
import {
  BAR_BOTTOM,
  BAR_HEIGHT,
  type Bar,
  CHART_HEIGHT,
  ICON_SIZE,
  LEFT,
  LINE_BOTTOM,
  type Mark,
  formatXpAxis,
  shapeOf,
} from "./chart-shape.ts";
import {
  type DayRange,
  formatFullRange,
  isSameRange,
  isWithin,
} from "./days.ts";
import { Message as PageMessage } from "./messages.ts";
import { type Series, backlogIn, totalAt } from "./series.ts";

type H = Html.H<PageMessage>;
type Content = View.Content<PageMessage, Scope.Scope>;

/** An icon above the graph. */
export interface ChartIcon extends Mark {
  readonly label: string;
  readonly icon: Content;
}

/** A dot on the line, for a level or a rank. */
export interface ChartDot extends Mark {
  readonly label: Content | string;
}

const Frame = Html.ref("Frame", "div");

const Message = UiSchema.TaggedEnum({
  Resized: { width: Schema.Finite },
  Entered: {},
  Measured: { left: Schema.Finite },
  /** `x` is where on the screen. */
  Moved: { bar: Schema.Int, x: Schema.Finite },
  Pointed: { bar: Schema.Int, x: Schema.Finite },
  Left: {},
});

/** Keeps how wide the graph is, and which bar is pointed at. */
const ChartFrame = Html.component({
  name: "ChartFrame",
  model: Schema.Struct({
    width: Schema.Int,
    /** Where the graph starts on the screen. */
    left: Schema.Finite,
    pointed: Schema.NullOr(
      Schema.Struct({ bar: Schema.Int, x: Schema.Finite }),
    ),
  }),
  message: Message,
  restore: false,
}).make({
  init: () => ({ width: 0, left: 0, pointed: null }),
  update: {
    Resized: ($, { width }) => $.evolve({ width: Math.floor(width) }),
    Entered: ($) =>
      $.run(
        HtmlCommand.measure(Frame, (rect) =>
          Message.Measured({
            left: Option.match(rect, {
              onNone: () => 0,
              onSome: ({ left }) => left,
            }),
          }),
        ),
      ),
    Measured: ($, { left }) => $.evolve({ left }),
    Moved: ($, { bar, x }) =>
      $.evolve({ pointed: { bar, x: x - $.model.left } }),
    Pointed: ($, { bar, x }) => $.evolve({ pointed: { bar, x } }),
    Left: ($) => $.evolve({ pointed: null }),
  },
  parts: (p, { width, pointed }) => ({
    width,
    pointed,
    frame: p.part("div", (div) =>
      div
        .ref(Frame)
        .onMount(
          HtmlMount.Size().pipe(
            Mount.map(({ width }) => Message.Resized({ width })),
          ),
        )
        .on("pointerenter", Message.Entered())
        .on("pointerleave", Message.Left()),
    ),
    bar: p.part("button", (button, bar: number, center: number) =>
      button
        .on("pointermove", ({ pointerType, x }) =>
          pointerType === "mouse" ? Message.Moved({ bar, x }) : undefined,
        )
        .on("focus", ({ focusVisible }) =>
          focusVisible ? Message.Pointed({ bar, x: center }) : undefined,
        )
        .on("blur", Message.Left()),
    ),
    icon: p.part("button", (button, bar: number, x: number) =>
      button.on("pointermove", ({ pointerType }) =>
        pointerType === "mouse" ? Message.Pointed({ bar, x }) : undefined,
      ),
    ),
  }),
});

/**
 * The total as a line, and what was gained as bars below it. A bar is a day, or
 * more when there are too many, and picks those days for the rest of the page.
 */
export const Chart = (
  h: H,
  options: {
    readonly series: Series;
    readonly range: DayRange;
    readonly icons: ReadonlyArray<ChartIcon>;
    readonly dots: ReadonlyArray<ChartDot>;
    /** More lines for the tip of a bar. */
    readonly notesOf: (range: DayRange) => ReadonlyArray<string>;
    readonly selection: DayRange | null;
  },
) =>
  ChartFrame(h, {
    key: "chart",
    view: ({ width, pointed, frame, bar, icon }) => {
      const { series, selection, notesOf } = options;
      const chart = frame(h.div)
        .class("relative")
        .style({ height: `${CHART_HEIGHT}px` });
      // The server doesn't know how wide it is.
      if (width === 0) return chart;

      const shape = shapeOf({ ...options, width });
      const { bars, top } = shape;
      const barAt = (day: number) =>
        bars.findIndex(({ range }) => isWithin({ day }, range));
      const pointedBar = pointed ? bars[pointed.bar] : undefined;

      return chart.children(
        h.svg
          .attrs({
            width: `${width}`,
            height: `${CHART_HEIGHT}`,
            "aria-hidden": "true",
          })
          .class(
            "absolute inset-0 overflow-visible fill-muted-foreground text-xs tabular-nums",
          )
          .children(
            selection && Selection(h, shape, options.range, selection),
            shape.icons.map(({ key, x }) =>
              h.line
                .key(`icon ${key}`)
                .attrs({
                  x1: `${x}`,
                  x2: `${x}`,
                  y1: `${ICON_SIZE + 6}`,
                  y2: `${LINE_BOTTOM}`,
                })
                .class("stroke-white/[0.07]"),
            ),
            TotalLine(h, { series, shape, width }),
            GridLine(h, {
              width,
              y: BAR_BOTTOM - BAR_HEIGHT,
              label: formatAmount(shape.barTop),
            }),
            GridLine(h, {
              width,
              y: BAR_BOTTOM,
              label: "0",
              class: "stroke-white/[0.18]",
            }),
            bars.map(
              (bar) =>
                bar.gain > 0 &&
                h.path
                  .key(`bar ${bar.range.from}`)
                  .attr("d", barPath(bar, shape.barTop))
                  .class(
                    selection &&
                      bar.range.from <= selection.to &&
                      bar.range.to >= selection.from
                      ? "fill-secondary-foreground"
                      : "fill-chart",
                  ),
            ),
            shape.labels.map(({ x, text }) =>
              h.svgText
                .key(`label ${text} ${x}`)
                .attrs({
                  x: `${x}`,
                  y: `${BAR_BOTTOM + 18}`,
                  "text-anchor": "middle",
                })
                .children(text),
            ),
            pointedBar?.isKnown &&
              h.circle
                .key("pointed")
                .attrs({
                  cx: `${pointedBar.left + pointedBar.width}`,
                  cy: `${shape.y(totalAt(series, pointedBar.range.to))}`,
                  r: "4",
                  "stroke-width": "2",
                })
                .class("fill-chart stroke-card"),
            shape.dots.map(({ key, x, y }) =>
              h.circle
                .key(`dot ${key}`)
                .attrs({
                  cx: `${x}`,
                  cy: `${y}`,
                  r: "5",
                  "stroke-width": "2",
                })
                .class("fill-secondary-foreground stroke-card"),
            ),
          ),

        shape.dots.map(({ key, x, y, label }) =>
          h.span
            .key(`dot ${key}`)
            .class(
              "pointer-events-none absolute flex -translate-x-1/2 -translate-y-full text-xs font-semibold text-secondary-foreground",
            )
            .style({ left: `${Math.min(width - 10, x)}px`, top: `${y - 7}px` })
            .children(label),
        ),

        bars.map(({ range, left, width, gain, isKnown }, index) =>
          bar(h.button, index, left + width / 2)
            .key(`bar ${range.from}`)
            .attrs({
              type: "button",
              // Empty days would only be in the way of a keyboard.
              tabindex: gain > 0 ? "0" : "-1",
              "aria-label": `${formatFullRange(range)}: ${describeGain(series, { isKnown, gain })}`,
              "aria-pressed": `${isSameRange(selection, range)}`,
            })
            .on("click", PageMessage.PickedDays({ days: range }))
            .class("absolute cursor-pointer hover:bg-white/[0.06]")
            .style({
              left: `${left}px`,
              width: `${width}px`,
              top: `${top}px`,
              height: `${BAR_BOTTOM - top}px`,
            }),
        ),

        shape.icons.map(({ key, x, day, label, icon: picture }) => {
          const index = barAt(day);
          const days = bars[index]?.range;
          return (
            days &&
            icon(h.button, index, x)
              .key(`icon ${key}`)
              .attrs({ type: "button", tabindex: "-1", "aria-label": label })
              .on("click", PageMessage.PickedDays({ days }))
              .class("absolute top-0 -translate-x-1/2 cursor-pointer")
              .style({ left: `${x}px` })
              .children(picture)
          );
        }),

        pointed &&
          pointedBar &&
          h.div
            .key("tip")
            .class(
              "pointer-events-none absolute z-10 w-max max-w-60 rounded-md border bg-background px-3 py-2 text-xs shadow-lg",
            )
            .style({
              top: `${top + 8}px`,
              ...(pointed.x > width / 2
                ? { right: `${width - pointed.x + 16}px` }
                : { left: `${pointed.x + 16}px` }),
            })
            .children(
              TipText(h, {
                series,
                bar: pointedBar,
                notes: notesOf(pointedBar.range),
              }),
            ),
      );
    },
  });

type Shape = ReturnType<typeof shapeOf>;

const Selection = (
  h: H,
  { x, top }: Shape,
  { from, to }: DayRange,
  selection: DayRange,
) => {
  if (selection.to < from || selection.from > to) return undefined;
  const left = x(Math.max(from, selection.from));
  return h.rect
    .key("selection")
    .attrs({
      x: `${left}`,
      width: `${x(Math.min(to, selection.to) + 1) - left}`,
      y: `${top}`,
      height: `${BAR_BOTTOM - top}`,
    })
    .class("fill-white/[0.07]");
};

const TotalLine = (
  h: H,
  options: {
    readonly series: Series;
    readonly shape: Shape;
    readonly width: number;
  },
) => {
  const { series, shape, width } = options;
  const { line, lineStart, lowest, growth, y } = shape;
  const parts = growth === 0 ? [0] : growth === 1 ? [0, 1] : [0, 0.5, 1];
  const label = (value: number) => {
    if (series.kind === "xp") return formatXpAxis(value, growth);
    return value < 1e5 ? formatNumber(value) : formatAmount(value);
  };
  return h.g.children(
    parts.map((part) => {
      const value = lowest + growth * part;
      return GridLine(h, { width, y: y(value), label: label(value) }).key(
        `${part}`,
      );
    }),
    h.path
      .attr("d", `${line}L${width},${LINE_BOTTOM}L${lineStart},${LINE_BOTTOM}Z`)
      .class("fill-chart/10"),
    h.path
      .attrs({ d: line, "stroke-width": "2", "stroke-linejoin": "round" })
      .class("fill-none stroke-chart"),
  );
};

const GridLine = (
  h: H,
  options: {
    readonly width: number;
    readonly y: number;
    readonly label: string;
    readonly class?: string;
  },
) => {
  const { width, y, label } = options;
  return h.g.children(
    h.line
      .attrs({ x1: `${LEFT}`, x2: `${width}`, y1: `${y}`, y2: `${y}` })
      .class(options.class ?? "stroke-white/[0.06]"),
    h.svgText
      .attrs({ x: `${LEFT - 8}`, y: `${y + 4}`, "text-anchor": "end" })
      .children(label),
  );
};

/** Rounded at the top only. */
const barPath = ({ left, width, gain }: Bar, barTop: number) => {
  const height = Math.max(2, (gain / barTop) * BAR_HEIGHT);
  const barWidth = Math.max(2, Math.min(44, width - 2));
  const r = Math.min(4, barWidth / 3, height);
  const x = left + (width - barWidth) / 2;
  return `M${x},${BAR_BOTTOM}v${r - height}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}v${height - r}z`;
};

const NOTHING = { xp: "No XP", kills: "No kills", log: "Nothing new" };
const UNITS = { xp: "XP", kills: "kills", log: "new" };

const describeGain = (
  { kind }: Series,
  { isKnown, gain }: Pick<Bar, "isKnown" | "gain">,
) => {
  if (!isKnown) return "Not tracked yet";
  if (gain === 0) return NOTHING[kind];
  const unit = kind === "kills" && gain === 1 ? "kill" : UNITS[kind];
  return `+${formatNumber(gain)} ${unit}`;
};

const TipText = (
  h: H,
  options: {
    readonly series: Series;
    readonly bar: Bar;
    readonly notes: ReadonlyArray<string>;
  },
) => {
  const { series, bar, notes } = options;
  const older = backlogIn(series, bar.range);
  const total = formatNumber(totalAt(series, bar.range.to));
  const muted = (text: string) =>
    h.p.class("text-muted-foreground").children(text);
  return [
    h.p.class("font-medium").children(formatFullRange(bar.range)),
    h.p
      .class(
        bar.gain > 0
          ? "font-semibold text-secondary-foreground"
          : "text-muted-foreground",
      )
      .children(describeGain(series, bar)),
    bar.isKnown &&
      muted(`${total} ${series.kind === "log" ? "slots" : "in total"}`),
    older > 0 && muted(`${formatNumber(older)} older slots came in`),
    ...notes.map((note) => h.p.key(note).children(note)),
  ];
};
