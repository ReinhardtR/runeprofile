import {
  HeartDesign,
  SUPPORTER_BADGES,
  SupporterBadge,
  badgeSvg,
} from "@runeprofile/runescape";

import { cn } from "~/shared/utils";

/**
 * The pixel heart next to a supporter's name. It takes up width but no height,
 * and a crown sticks out above it, so a badge never moves what is around it.
 */
export function Badge({
  badge,
  design,
  size = 18,
  className,
}: {
  badge: SupporterBadge;
  design?: HeartDesign;
  /** Width of the heart, the same for every badge. */
  size?: number;
  className?: string;
}) {
  const heartHeight = (size * 12) / 13;
  return (
    <span
      className={cn(
        "relative inline-block h-0 shrink-0 self-center",
        className,
      )}
      style={{ width: size }}
    >
      <img
        src={`data:image/svg+xml,${encodeURIComponent(badgeSvg(badge, design))}`}
        alt={SUPPORTER_BADGES[badge]}
        title={SUPPORTER_BADGES[badge]}
        className="absolute left-0 max-w-none"
        style={{ width: size, bottom: -heartHeight / 2 }}
      />
    </span>
  );
}
