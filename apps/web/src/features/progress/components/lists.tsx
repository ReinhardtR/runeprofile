import React from "react";

import { SeriesIcon } from "~/features/progress/components/icons";
import { Series } from "~/features/progress/progress";
import { cn } from "~/shared/utils";

export function Section({
  title,
  count,
  isFlush,
  children,
}: {
  title: string;
  count?: React.ReactNode;
  /** For rows that have their own padding, to click on. */
  isFlush?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-lg border bg-card",
        isFlush ? "p-1.5" : "p-4 sm:p-5",
      )}
    >
      <h2
        className={cn(
          "text-sm font-semibold",
          isFlush ? "px-3 pb-2 pt-2.5" : "mb-3.5",
        )}
      >
        {title}
        {!!count && (
          <span className="ml-1.5 font-normal text-muted-foreground">
            {count}
          </span>
        )}
      </h2>
      {children}
    </section>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** The first few of a list, with a button for the rest. */
export function LongList<T>({
  items,
  limit,
  phoneLimit = limit,
  render,
  className,
  buttonClassName,
}: {
  items: T[];
  limit: number;
  phoneLimit?: number;
  /** Put the class on the item: it hides the ones past the limit. */
  render: (item: T, className: string | undefined) => React.ReactNode;
  className?: string;
  buttonClassName?: string;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const button = (hidden: number, className?: string) =>
    hidden > 0 && (
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          "cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground",
          buttonClassName,
          className,
        )}
      >
        {isOpen ? "Show less" : `Show ${hidden} more`}
      </button>
    );
  return (
    <>
      <div className={className}>
        {(isOpen ? items : items.slice(0, Math.max(limit, phoneLimit))).map(
          (item, index) =>
            render(
              item,
              !isOpen && index >= phoneLimit ? "max-md:hidden" : undefined,
            ),
        )}
      </div>
      {button(items.length - limit, "max-md:hidden")}
      {button(items.length - phoneLimit, "md:hidden")}
    </>
  );
}

/** A name with something on the right. */
export function Line({
  icon,
  detail,
  isHighlighted,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  icon: React.ReactNode;
  detail: React.ReactNode;
  isHighlighted?: boolean;
}) {
  return (
    <div
      className={cn("flex min-w-0 items-center gap-x-2.5 text-sm", className)}
      {...props}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span
        className={cn(
          "shrink-0 text-xs text-muted-foreground",
          isHighlighted && "font-medium text-osrs-yellow",
        )}
      >
        {detail}
      </span>
    </div>
  );
}

/** One skill, boss or part of the log, which opens its graph. */
export function SeriesRow({
  series,
  detail,
  value,
  share,
  isSelected,
  onSelect,
  className,
}: {
  series: Series;
  detail?: React.ReactNode;
  value: React.ReactNode;
  /** How much of the bar is filled, up to 1. */
  share: number;
  isSelected: boolean;
  onSelect: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={cn(
        "grid w-full cursor-pointer break-inside-avoid grid-cols-[24px_minmax(0,1fr)_18%_72px] items-center gap-x-3 rounded-md px-3 py-1.5 text-left text-sm hover:bg-white/[0.04] aria-pressed:bg-white/[0.08] sm:grid-cols-[24px_minmax(0,1fr)_30%_72px]",
        className,
      )}
    >
      <SeriesIcon series={series} />
      <span className="flex min-w-0 items-baseline gap-x-2">
        <span className="truncate">{series.label}</span>
        {detail && (
          <span className="shrink-0 text-xs text-muted-foreground">
            {detail}
          </span>
        )}
      </span>
      <span className="h-1.5 rounded-full bg-white/[0.05]">
        <span
          className="block h-full rounded-full bg-chart"
          // Never too short to see.
          style={{ width: share > 0 ? `${Math.max(1.5, share * 100)}%` : 0 }}
        />
      </span>
      <span className="text-right font-semibold tabular-nums">{value}</span>
    </button>
  );
}
