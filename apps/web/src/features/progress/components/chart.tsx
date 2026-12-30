import React from "react";

import {
  DayRange,
  formatAmount,
  formatDay,
  formatFullRange,
  formatNumber,
  getDayOfMonth,
  getMonthName,
  getWeekdayName,
  getYear,
} from "~/features/progress/format";
import {
  Series,
  getBacklog,
  getGain,
  getTotalAt,
} from "~/features/progress/progress";
import { cn } from "~/shared/utils";

/** An icon above the graph. */
export type ChartIcon = {
  key: string;
  day: number;
  weight: number;
  label: string;
  icon: React.ReactNode;
};

/** A dot on the line, for a level or a rank. */
export type ChartDot = {
  key: string;
  day: number;
  weight: number;
  label: React.ReactNode;
};

const LEFT = 46;
const ICON_SIZE = 26;
const LINE_HEIGHT = 170;
const GAP = 18;
const BAR_HEIGHT = 70;
const AXIS_HEIGHT = 22;
/** Room above the line: for icons, or for the labels of dots. */
const ICON_ROOM = 40;
const DOT_ROOM = 20;

/** The same for every graph, so the page below stays where it is. */
export const CHART_HEIGHT =
  ICON_ROOM + LINE_HEIGHT + GAP + BAR_HEIGHT + AXIS_HEIGHT;

/**
 * The total as a line, and what was gained as bars below it. A bar is a day, or
 * more when there are too many, and picks those days for the rest of the page.
 */
export function ProgressChart({
  series,
  range,
  icons = [],
  dots = [],
  getNotes,
  selection,
  onSelect,
}: {
  series: Series;
  range: DayRange;
  icons?: ChartIcon[];
  dots?: ChartDot[];
  /** More lines for the tooltip of a bar. */
  getNotes: (range: DayRange) => string[];
  selection: DayRange | null;
  onSelect: (range: DayRange) => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const width = useWidth(ref);
  return (
    <div ref={ref} className="relative" style={{ height: CHART_HEIGHT }}>
      {/* The server doesn't know how wide it is. */}
      {width > 0 && (
        <Drawing
          {...{ width, series, range, icons, dots, getNotes }}
          {...{ selection, onSelect }}
        />
      )}
    </div>
  );
}

function Drawing({
  width,
  series,
  range,
  icons,
  dots,
  getNotes,
  selection,
  onSelect,
}: Required<React.ComponentProps<typeof ProgressChart>> & { width: number }) {
  const [hovered, setHovered] = React.useState<{
    index: number;
    x: number;
  } | null>(null);

  const { from, to } = range;
  const days = to - from + 1;
  const x = (day: number) => LEFT + ((day - from) / days) * (width - LEFT);

  const shownIcons = pickApart(
    icons
      .filter((icon) => icon.day >= from && icon.day <= to)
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
  const lineTop =
    shownIcons.length > 0 ? ICON_ROOM : dots.length > 0 ? DOT_ROOM : 6;
  const lineBottom = CHART_HEIGHT - AXIS_HEIGHT - BAR_HEIGHT - GAP;
  const barBottom = CHART_HEIGHT - AXIS_HEIGHT;

  // The line starts with what was there before the first day we know.
  const start = Math.max(from, series.since ?? from);
  const line: { x: number; total: number }[] = [];
  let total = getTotalAt(series, start - 1);
  line.push({ x: x(start), total });
  const changes = new Map<number, number>();
  for (const [day, amount] of [...series.gains, ...(series.backlog ?? [])]) {
    changes.set(day, (changes.get(day) ?? 0) + amount);
  }
  for (let day = start; day <= to; day++) {
    total += changes.get(day) ?? 0;
    line.push({ x: x(day + 1), total });
  }
  const lowest = line[0]!.total;
  const growth = total - lowest;
  const y = (value: number) =>
    growth === 0
      ? (lineTop + lineBottom) / 2
      : lineBottom -
        6 -
        ((value - lowest) / growth) * (lineBottom - lineTop - 14);
  const path = line
    .map((point, i) => `${i ? "L" : "M"}${point.x},${y(point.total)}`)
    .join("");

  const bars = splitRange(range).map((range) => ({
    range,
    left: x(range.from),
    width: x(range.to + 1) - x(range.from),
    gain: getGain(series, range),
    isKnown: series.since !== null && range.to >= series.since,
  }));
  const top = roundUp(Math.max(1, ...bars.map((bar) => bar.gain)));

  const shownDots = pickApart(
    dots
      .filter((dot) => dot.day >= start && dot.day <= to)
      .map((dot) => ({ ...dot, x: x(dot.day + 1) })),
    34,
  );

  const tooltip = hovered && bars[hovered.index];

  return (
    <div onPointerLeave={() => setHovered(null)}>
      <svg
        width={width}
        height={CHART_HEIGHT}
        aria-hidden
        className="absolute inset-0 overflow-visible fill-muted-foreground text-xs tabular-nums"
      >
        {selection && selection.to >= from && selection.from <= to && (
          <rect
            x={x(Math.max(from, selection.from))}
            width={
              x(Math.min(to, selection.to) + 1) -
              x(Math.max(from, selection.from))
            }
            y={lineTop}
            height={barBottom - lineTop}
            className="fill-white/[0.07]"
          />
        )}
        {shownIcons.map((icon) => (
          <line
            key={icon.key}
            x1={icon.x}
            x2={icon.x}
            y1={ICON_SIZE + 6}
            y2={lineBottom}
            className="stroke-white/[0.07]"
          />
        ))}

        {(growth === 0 ? [0] : growth === 1 ? [0, 1] : [0, 0.5, 1]).map(
          (part) => {
            const value = lowest + growth * part;
            return (
              <GridLine key={part} width={width} y={y(value)}>
                {series.kind === "xp"
                  ? formatXpAxis(value, growth)
                  : value < 1e5
                    ? formatNumber(value)
                    : formatAmount(value)}
              </GridLine>
            );
          },
        )}
        <path
          d={`${path}L${line.at(-1)!.x},${lineBottom}L${line[0]!.x},${lineBottom}Z`}
          className="fill-chart/10"
        />
        <path
          d={path}
          className="fill-none stroke-chart"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        <GridLine width={width} y={barBottom - BAR_HEIGHT}>
          {formatAmount(top)}
        </GridLine>
        <GridLine width={width} y={barBottom} className="stroke-white/[0.18]">
          0
        </GridLine>
        {bars.map(
          (bar) =>
            bar.gain > 0 && (
              <Bar
                key={bar.range.from}
                left={bar.left}
                width={bar.width}
                bottom={barBottom}
                height={Math.max(2, (bar.gain / top) * BAR_HEIGHT)}
                className={
                  selection &&
                  bar.range.from <= selection.to &&
                  bar.range.to >= selection.from
                    ? "fill-secondary-foreground"
                    : "fill-chart"
                }
              />
            ),
        )}
        {getDayLabels(range, x, width).map(({ x, text }) => (
          <text key={text + x} x={x} y={barBottom + 18} textAnchor="middle">
            {text}
          </text>
        ))}

        {tooltip?.isKnown && (
          <circle
            cx={tooltip.left + tooltip.width}
            cy={y(getTotalAt(series, tooltip.range.to))}
            r={4}
            className="fill-chart stroke-card"
            strokeWidth={2}
          />
        )}
        {shownDots.map((dot) => (
          <circle
            key={dot.key}
            cx={dot.x}
            cy={y(getTotalAt(series, dot.day))}
            r={5}
            className="fill-secondary-foreground stroke-card"
            strokeWidth={2}
          />
        ))}
      </svg>

      {shownDots.map((dot) => (
        <span
          key={dot.key}
          className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full text-xs font-semibold text-secondary-foreground"
          style={{
            left: Math.min(width - 10, dot.x),
            top: y(getTotalAt(series, dot.day)) - 7,
          }}
        >
          {dot.label}
        </span>
      ))}

      {bars.map((bar, index) => (
        <button
          key={bar.range.from}
          type="button"
          // Empty days would only be in the way of a keyboard.
          tabIndex={bar.gain > 0 ? 0 : -1}
          aria-label={`${formatFullRange(bar.range)}: ${describeGain(series, bar)}`}
          aria-pressed={
            selection?.from === bar.range.from && selection.to === bar.range.to
          }
          onClick={() => onSelect(bar.range)}
          onPointerMove={(event) =>
            event.pointerType === "mouse" &&
            setHovered({
              index,
              x:
                event.clientX -
                event.currentTarget.parentElement!.getBoundingClientRect().left,
            })
          }
          onFocus={(event) =>
            event.currentTarget.matches(":focus-visible") &&
            setHovered({ index, x: bar.left + bar.width / 2 })
          }
          onBlur={() => setHovered(null)}
          className="absolute cursor-pointer hover:bg-white/[0.06]"
          style={{
            left: bar.left,
            width: bar.width,
            top: lineTop,
            height: barBottom - lineTop,
          }}
        />
      ))}

      {shownIcons.map((icon) => (
        <button
          key={icon.key}
          type="button"
          tabIndex={-1}
          aria-label={icon.label}
          onClick={() =>
            onSelect(
              bars.find(
                ({ range }) => icon.day >= range.from && icon.day <= range.to,
              )!.range,
            )
          }
          onPointerMove={(event) =>
            event.pointerType === "mouse" &&
            setHovered({
              index: bars.findIndex(
                ({ range }) => icon.day >= range.from && icon.day <= range.to,
              ),
              x: icon.x,
            })
          }
          className="absolute top-0 -translate-x-1/2 cursor-pointer"
          style={{ left: icon.x }}
        >
          {icon.icon}
        </button>
      ))}

      {tooltip && (
        <div
          className="pointer-events-none absolute z-10 w-max max-w-60 rounded-md border bg-background px-3 py-2 text-xs shadow-lg"
          style={{
            top: lineTop + 8,
            ...(hovered.x > width / 2
              ? { right: width - hovered.x + 16 }
              : { left: hovered.x + 16 }),
          }}
        >
          <p className="font-medium">{formatFullRange(tooltip.range)}</p>
          <p
            className={cn(
              tooltip.gain > 0
                ? "font-semibold text-secondary-foreground"
                : "text-muted-foreground",
            )}
          >
            {describeGain(series, tooltip)}
          </p>
          {tooltip.isKnown && (
            <p className="text-muted-foreground">
              {formatNumber(getTotalAt(series, tooltip.range.to))}{" "}
              {series.kind === "log" ? "slots" : "in total"}
            </p>
          )}
          {getBacklog(series, tooltip.range) > 0 && (
            <p className="text-muted-foreground">
              {formatNumber(getBacklog(series, tooltip.range))} older slots came
              in
            </p>
          )}
          {getNotes(tooltip.range).map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      )}
    </div>
  );
}

const NOTHING = { xp: "No XP", kills: "No kills", log: "Nothing new" };
const UNITS = { xp: "XP", kills: "kills", log: "new" };

const describeGain = (
  { kind }: Series,
  { isKnown, gain }: { isKnown: boolean; gain: number },
) => {
  if (!isKnown) return "Not tracked yet";
  if (gain === 0) return NOTHING[kind];
  const unit = kind === "kills" && gain === 1 ? "kill" : UNITS[kind];
  return `+${formatNumber(gain)} ${unit}`;
};

const GridLine = ({
  width,
  y,
  className = "stroke-white/[0.06]",
  children,
}: {
  width: number;
  y: number;
  className?: string;
  children: React.ReactNode;
}) => (
  <>
    <line x1={LEFT} x2={width} y1={y} y2={y} className={className} />
    <text x={LEFT - 8} y={y + 4} textAnchor="end">
      {children}
    </text>
  </>
);

/** Rounded at the top only. */
function Bar({
  left,
  width,
  bottom,
  height,
  className,
}: {
  left: number;
  width: number;
  bottom: number;
  height: number;
  className: string;
}) {
  const barWidth = Math.max(2, Math.min(44, width - 2));
  const r = Math.min(4, barWidth / 3, height);
  const x = left + (width - barWidth) / 2;
  return (
    <path
      d={`M${x},${bottom}v${r - height}q0,${-r} ${r},${-r}h${barWidth - 2 * r}q${r},0 ${r},${r}v${height - r}z`}
      className={className}
    />
  );
}

function useWidth(ref: React.RefObject<HTMLElement | null>) {
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** Days up to a month and a half, then weeks, and months after two years. */
function splitRange({ from, to }: DayRange): DayRange[] {
  const days = to - from + 1;
  const step = days <= 45 ? 1 : days <= 800 ? 7 : 28;
  const ranges: DayRange[] = [];
  // From the end, so the last one is whole.
  for (let last = to; last >= from; last -= step) {
    ranges.unshift({ from: Math.max(from, last - step + 1), to: last });
  }
  return ranges;
}

/** The ones that matter most, without any on top of each other. */
function pickApart<T extends { x: number; weight: number }>(
  items: T[],
  distance: number,
): T[] {
  const picked: T[] = [];
  for (const item of [...items].sort((a, b) => b.weight - a.weight)) {
    if (picked.some((other) => Math.abs(other.x - item.x) < distance)) continue;
    picked.push(item);
  }
  return picked;
}

/** The first round number that is enough. */
function roundUp(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  return (
    [1, 2, 3, 4, 5, 6, 8, 10].find((step) => value <= step * power)! * power
  );
}

/** With enough digits to tell the lines apart. */
function formatXpAxis(value: number, growth: number) {
  if (value < 1e6) return formatAmount(value);
  const digits = Math.ceil(-Math.log10(Math.max(1, growth) / 2e6));
  return `${(value / 1e6).toFixed(Math.max(1, Math.min(growth > 0 ? 3 : 1, digits)))}M`;
}

const DAY_LABEL_WIDTH = 66;
const MONTH_LABEL_WIDTH = 44;

function getDayLabels(
  { from, to }: DayRange,
  x: (day: number) => number,
  width: number,
) {
  const labels: { x: number; text: string }[] = [];
  const days = to - from + 1;
  if (days > 60) {
    for (let day = from; day <= to; day++) {
      const last = labels.at(-1)?.x ?? -Infinity;
      if (getDayOfMonth(day) !== 1 || x(day) > width - 12) continue;
      if (x(day) - last > MONTH_LABEL_WIDTH) {
        const month = getMonthName(day);
        labels.push({
          x: x(day),
          text: month === "Jan" ? getYear(day) : month,
        });
      }
    }
    return labels;
  }
  const step = Math.ceil(DAY_LABEL_WIDTH / (x(from + 1) - x(from)));
  for (let day = to; day >= from; day -= step) {
    const center = x(day + 0.5);
    if (center < LEFT + 14) continue;
    labels.push({
      x: Math.min(width - 18, center),
      text:
        days <= 8
          ? `${getWeekdayName(day)} ${getDayOfMonth(day)}`
          : formatDay(day),
    });
  }
  return labels;
}
