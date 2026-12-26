import { cn } from "~/shared/utils";

export type ProgressTone =
  "red" | "low" | "medium" | "high" | "yellow" | "green" | "shimmer";

const TONE_CLASS: Record<ProgressTone, string> = {
  red: "osrs-bar-fill text-osrs-red",
  low: "osrs-bar-fill text-osrs-diary-low",
  medium: "osrs-bar-fill text-osrs-diary-med",
  high: "osrs-bar-fill text-osrs-diary-high",
  yellow: "osrs-bar-fill text-[#d8c500]",
  green: "osrs-bar-fill text-osrs-green",
  shimmer: "shimmer-bar",
};

/** A bar with a black outline, optionally notched into equal segments. */
export function ProgressBar({
  value,
  max,
  tone,
  segments = 1,
  className,
  children,
}: {
  value: number;
  max: number;
  tone: ProgressTone;
  segments?: number;
  className?: string;
  /** Drawn centered on top of the bar. */
  children?: React.ReactNode;
}) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;

  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn(
        "relative h-2 w-full overflow-hidden border border-black bg-black/60",
        className,
      )}
    >
      <div
        className={cn("h-full", TONE_CLASS[tone])}
        style={{ width: `${percent}%` }}
      />
      {Array.from({ length: segments - 1 }, (_, i) => (
        <div
          key={i}
          className="absolute inset-y-0 w-px bg-black"
          style={{ left: `${((i + 1) / segments) * 100}%` }}
        />
      ))}
      {children && (
        <div className="absolute inset-0 flex items-center justify-center">
          {children}
        </div>
      )}
    </div>
  );
}
