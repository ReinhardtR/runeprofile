import { Array } from "effect";

import { formatAmount } from "@runeprofile/ui/numbers";

import {
  type DayRange,
  dayOfMonth,
  formatDay,
  isWithin,
  monthName,
  weekdayName,
  yearOf,
} from "./days.ts";
import { type Series, gainIn, isKnown, totalAt } from "./series.ts";

/** Something above the graph or on its line. The heaviest win the room. */
export interface Mark {
  readonly key: string;
  readonly day: number;
  readonly weight: number;
}

export const LEFT = 46;
export const ICON_SIZE = 26;
export const BAR_HEIGHT = 70;
const LINE_HEIGHT = 170;
const GAP = 18;
const AXIS_HEIGHT = 22;
/** Room above the line: for icons, or for the labels of dots. */
const ICON_ROOM = 40;
const DOT_ROOM = 20;

/** The same for every graph, so the page below stays where it is. */
export const CHART_HEIGHT =
  ICON_ROOM + LINE_HEIGHT + GAP + BAR_HEIGHT + AXIS_HEIGHT;
export const BAR_BOTTOM = CHART_HEIGHT - AXIS_HEIGHT;
export const LINE_BOTTOM = BAR_BOTTOM - BAR_HEIGHT - GAP;

/** Days up to a month and a half, then weeks, and months after two years. */
export const splitRange = ({ from, to }: DayRange): ReadonlyArray<DayRange> => {
  const days = to - from + 1;
  const step = days <= 45 ? 1 : days <= 800 ? 7 : 28;
  // From the end, so the last one is whole.
  return Array.makeBy(Math.ceil(days / step), (index) => {
    const last = to - index * step;
    return { from: Math.max(from, last - step + 1), to: last };
  }).reverse();
};

/** The ones that matter most, without any on top of each other. */
export const pickApart = <
  T extends { readonly x: number; readonly weight: number },
>(
  items: ReadonlyArray<T>,
  distance: number,
) => {
  const picked: Array<T> = [];
  for (const item of items.toSorted((a, b) => b.weight - a.weight)) {
    if (picked.every((other) => Math.abs(other.x - item.x) >= distance)) {
      picked.push(item);
    }
  }
  return picked;
};

/** The first round number that is enough. */
export const roundUp = (value: number) => {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 3, 4, 5, 6, 8].find((step) => value <= step * power);
  return (step ?? 10) * power;
};

/** With enough digits to tell the lines apart. */
export const formatXpAxis = (value: number, growth: number) => {
  if (value < 1e6) return formatAmount(value);
  const digits = Math.ceil(-Math.log10(Math.max(1, growth) / 2e6));
  return `${(value / 1e6).toFixed(Math.max(1, Math.min(growth > 0 ? 3 : 1, digits)))}M`;
};

interface DayLabel {
  readonly x: number;
  readonly text: string;
}
type ToX = (day: number) => number;

const DAY_LABEL_WIDTH = 66;
const MONTH_LABEL_WIDTH = 44;

const monthLabels = ({ from, to }: DayRange, x: ToX, width: number) => {
  const labels: Array<DayLabel> = [];
  for (const day of Array.range(from, to)) {
    if (dayOfMonth(day) !== 1 || x(day) > width - 12) continue;
    if (x(day) - (labels.at(-1)?.x ?? -Infinity) <= MONTH_LABEL_WIDTH) continue;
    const month = monthName(day);
    labels.push({ x: x(day), text: month === "Jan" ? yearOf(day) : month });
  }
  return labels;
};

export const dayLabels = (
  range: DayRange,
  x: ToX,
  width: number,
): ReadonlyArray<DayLabel> => {
  const { from, to } = range;
  const days = to - from + 1;
  if (days > 60) return monthLabels(range, x, width);
  const step = Math.ceil(DAY_LABEL_WIDTH / (x(from + 1) - x(from)));
  const labels: Array<DayLabel> = [];
  for (let day = to; day >= from; day -= step) {
    const center = x(day + 0.5);
    if (center < LEFT + 14) continue;
    labels.push({
      x: Math.min(width - 18, center),
      text:
        days <= 8 ? `${weekdayName(day)} ${dayOfMonth(day)}` : formatDay(day),
    });
  }
  return labels;
};

/** Where everything in the graph goes, in pixels. */
export const shapeOf = <Icon extends Mark, Dot extends Mark>(options: {
  readonly width: number;
  readonly series: Series;
  readonly range: DayRange;
  readonly icons: ReadonlyArray<Icon>;
  readonly dots: ReadonlyArray<Dot>;
}) => {
  const { width, series, range } = options;
  const { from, to } = range;
  const x: ToX = (day) =>
    LEFT + ((day - from) / (to - from + 1)) * (width - LEFT);

  const icons = pickApart(
    options.icons
      .filter((icon) => isWithin(icon, range))
      // Above its day, but not outside the graph.
      .map((icon) => ({
        ...icon,
        x: Math.max(
          LEFT + ICON_SIZE / 2,
          Math.min(width - ICON_SIZE / 2, x(icon.day + 0.5)),
        ),
      })),
    ICON_SIZE + 5,
  );
  const top =
    icons.length > 0 ? ICON_ROOM : options.dots.length > 0 ? DOT_ROOM : 6;

  // The line starts with what was there before the first day we know.
  const start = Math.max(from, series.since ?? from);
  const lowest = totalAt(series, start - 1);
  const changes = new Map<number, number>();
  for (const [day, amount] of [...series.gains, ...series.backlog]) {
    changes.set(day, (changes.get(day) ?? 0) + amount);
  }
  const totals = Array.scan(
    Array.range(start, to),
    lowest,
    (total, day) => total + (changes.get(day) ?? 0),
  );
  const growth = Array.lastNonEmpty(totals) - lowest;
  const y = (value: number) =>
    growth === 0
      ? (top + LINE_BOTTOM) / 2
      : LINE_BOTTOM -
        6 -
        ((value - lowest) / growth) * (LINE_BOTTOM - top - 14);

  const bars = splitRange(range).map((range) => ({
    range,
    left: x(range.from),
    width: x(range.to + 1) - x(range.from),
    gain: gainIn(series, range),
    isKnown: isKnown(series, range),
  }));

  return {
    x,
    y,
    top,
    lowest,
    growth,
    icons,
    line: totals
      .map((total, i) => `${i ? "L" : "M"}${x(start + i)},${y(total)}`)
      .join(""),
    lineStart: x(start),
    bars,
    barTop: roundUp(Math.max(1, ...bars.map(({ gain }) => gain))),
    dots: pickApart(
      options.dots
        .filter(({ day }) => day >= start && day <= to)
        .map((dot) => ({
          ...dot,
          x: x(dot.day + 1),
          y: y(totalAt(series, dot.day)),
        })),
      34,
    ),
    labels: dayLabels(range, x, width),
  };
};
export type Bar = ReturnType<typeof shapeOf>["bars"][number];
