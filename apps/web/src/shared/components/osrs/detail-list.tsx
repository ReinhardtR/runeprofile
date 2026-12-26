import { cn } from "~/shared/utils";

/** Label/value lines for tooltips and popovers, separated by hairlines. */
export function DetailList({
  rows,
  className,
}: {
  rows: readonly { label: string; value: React.ReactNode }[];
  className?: string;
}) {
  return (
    <dl
      className={cn(
        "flex min-w-[180px] flex-col divide-y divide-border text-sm font-semibold",
        className,
      )}
    >
      {rows.map(({ label, value }) => (
        <div
          key={label}
          className="flex items-center justify-between gap-x-6 py-1"
        >
          <dt className="text-foreground">{label}</dt>
          <dd className="text-secondary-foreground tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
