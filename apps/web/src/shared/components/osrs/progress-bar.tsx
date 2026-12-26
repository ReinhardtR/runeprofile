import { cn } from "~/shared/utils";

export type ProgressTone =
  "red" | "low" | "medium" | "high" | "yellow" | "green" | "points" | "shimmer";

const TONE_CLASS: Record<ProgressTone, string> = {
  red: "bg-osrs-red",
  low: "bg-osrs-diary-low",
  medium: "bg-osrs-diary-med",
  high: "bg-osrs-diary-high",
  yellow: "bg-osrs-yellow",
  green: "bg-osrs-green",
  points:
    "bg-[linear-gradient(rgb(25,100,25),rgb(40,155,40)_20%,rgb(65,210,65)_45%_55%,rgb(40,155,40)_80%,rgb(25,100,25))]",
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
        "relative h-[10px] w-full overflow-hidden border-2 border-black",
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
          className="absolute inset-y-0 w-0.5 bg-black"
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
