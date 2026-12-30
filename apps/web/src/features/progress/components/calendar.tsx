import React from "react";

import { Section } from "~/features/progress/components/lists";
import {
  DayRange,
  formatFullRange,
  getDayOfMonth,
  getMonthName,
  getWeekday,
} from "~/features/progress/format";
import { NewSlot } from "~/features/progress/progress";
import { cn } from "~/shared/utils";

const WEEKS = 53;
const MAX_NAMES = 6;

/** By how many new slots a day at least has. */
const SHADES: [number, string][] = [
  [7, "bg-[#b3b5ff]"],
  [4, "bg-[#6d71e6]"],
  [2, "bg-[#46489a]"],
  [1, "bg-[#2b2b52]"],
  [0, "bg-white/[0.045]"],
];
const getShade = (count: number) =>
  SHADES.find(([least]) => count >= least)![1];

/** The last year, a column for each week from Monday. */
export function LogCalendar({
  newSlots,
  today,
  firstDay,
  selection,
  onSelect,
}: {
  newSlots: NewSlot[];
  today: number;
  /** Nothing is known of the days before. */
  firstDay: number;
  selection: DayRange | null;
  onSelect: (range: DayRange) => void;
}) {
  const [hovered, setHovered] = React.useState<{
    day: number;
    /** Where it is in the frame. */
    x: number;
    y: number;
    isOnRight: boolean;
  } | null>(null);
  const frameRef = React.useRef<HTMLDivElement>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // On a phone it doesn't fit, and the last weeks matter most.
  React.useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollLeft = element.scrollWidth;
  }, []);

  const byDay = React.useMemo(() => {
    const byDay = new Map<number, NewSlot[]>();
    for (const slot of newSlots) {
      byDay.set(slot.day, [...(byDay.get(slot.day) ?? []), slot]);
    }
    byDay.forEach((slots) =>
      slots.sort((a, b) => (b.oneIn ?? 0) - (a.oneIn ?? 0)),
    );
    return byDay;
  }, [newSlots]);

  const thisMonday = today - ((getWeekday(today) + 6) % 7);
  const mondays = Array.from(
    { length: WEEKS },
    (_, week) => thisMonday - (WEEKS - 1 - week) * 7,
  );

  const show = (element: HTMLElement, day: number) => {
    const cell = element.getBoundingClientRect();
    const frame = frameRef.current!.getBoundingClientRect();
    const x = cell.left - frame.left;
    setHovered({
      day,
      x,
      y: cell.bottom - frame.top,
      isOnRight: x > frame.width / 2,
    });
  };
  const slots = hovered ? (byDay.get(hovered.day) ?? []) : [];

  return (
    <Section title="Every day of the last year">
      <div
        ref={frameRef}
        className="relative"
        onPointerLeave={() => setHovered(null)}
      >
        <div
          ref={scrollRef}
          onScroll={() => setHovered(null)}
          className="overflow-x-auto pb-1 [scrollbar-width:thin]"
        >
          <div
            className="grid grid-flow-col gap-[3px] text-xs text-muted-foreground"
            style={{
              gridTemplateColumns: `28px repeat(${WEEKS}, minmax(11px, 1fr))`,
              gridTemplateRows: "16px repeat(7, auto)",
            }}
          >
            <span />
            {["Mon", "", "Wed", "", "Fri", "", ""].map((name, index) => (
              <span key={index} className="flex items-center leading-none">
                {name}
              </span>
            ))}
            {mondays.map((monday, week) => (
              <React.Fragment key={monday}>
                <span className="w-0 whitespace-nowrap leading-none">
                  {getDayOfMonth(monday) <= 7 &&
                    week < WEEKS - 1 &&
                    getMonthName(monday)}
                </span>
                {Array.from({ length: 7 }, (_, index) => {
                  const day = monday + index;
                  if (day > today) {
                    return <span key={day} className="aspect-square" />;
                  }
                  const count = byDay.get(day)?.length ?? 0;
                  const isSelected =
                    selection?.from === day && selection.to === day;
                  const className = cn(
                    "aspect-square rounded-[3px] hover:outline hover:outline-foreground",
                    getShade(count),
                    day < firstDay && "opacity-40",
                    isSelected && "outline-2 outline-secondary-foreground",
                  );
                  const onPointerEnter = (
                    event: React.PointerEvent<HTMLElement>,
                  ) =>
                    event.pointerType === "mouse" &&
                    show(event.currentTarget, day);
                  if (count === 0) {
                    return (
                      <span key={day} {...{ className, onPointerEnter }} />
                    );
                  }
                  const range = { from: day, to: day };
                  return (
                    <button
                      key={day}
                      type="button"
                      aria-label={`${formatFullRange(range)}: ${count} new`}
                      aria-pressed={isSelected}
                      onClick={() => onSelect(range)}
                      onPointerEnter={onPointerEnter}
                      onFocus={(event) =>
                        event.currentTarget.matches(":focus-visible") &&
                        show(event.currentTarget, day)
                      }
                      onBlur={() => setHovered(null)}
                      className={cn(className, "cursor-pointer")}
                    />
                  );
                })}
              </React.Fragment>
            ))}
          </div>
        </div>

        {hovered && (
          <div
            className="pointer-events-none absolute z-10 w-max max-w-60 rounded-md border bg-background px-3 py-2 text-xs shadow-lg"
            style={{
              top: hovered.y + 6,
              ...(hovered.isOnRight
                ? { right: `calc(100% - ${hovered.x + 14}px)` }
                : { left: hovered.x }),
            }}
          >
            <p className="font-medium">
              {formatFullRange({ from: hovered.day, to: hovered.day })}
            </p>
            {slots.length > 0 ? (
              <p className="font-semibold text-secondary-foreground">
                +{slots.length} new
              </p>
            ) : (
              <p className="text-muted-foreground">
                {hovered.day < firstDay ? "Not tracked yet" : "Nothing new"}
              </p>
            )}
            {slots.slice(0, MAX_NAMES).map((slot) => (
              <p key={slot.itemId}>{slot.name}</p>
            ))}
            {slots.length > MAX_NAMES && (
              <p className="text-muted-foreground">
                and {slots.length - MAX_NAMES} more
              </p>
            )}
          </div>
        )}
      </div>

      <p className="mt-3 flex items-center justify-end gap-x-1 text-xs text-muted-foreground">
        1
        {SHADES.slice(0, -1)
          .reverse()
          .map(([least, shade]) => (
            <span
              key={least}
              className={cn("size-[11px] rounded-[2px]", shade)}
            />
          ))}
        7 or more
      </p>
    </Section>
  );
}
