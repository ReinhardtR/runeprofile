import {
  SUPPORTER_BADGES,
  SupporterBadge,
  badgeSvg,
} from "@runeprofile/runescape";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/shared/components/ui/tooltip";
import { cn } from "~/shared/utils";

const MEANINGS: Record<SupporterBadge, string> = {
  supporter: "Supports RuneProfile on Patreon",
  "early-supporter": "Supported RuneProfile before it was on Patreon",
};

/**
 * The pixel heart next to a supporter's name. It takes up width but no height,
 * and a crown sticks out above it, so a badge never moves what is around it.
 */
export function Badge({
  badge,
  size = 18,
  className,
}: {
  badge: SupporterBadge;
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
      <Tooltip>
        <TooltipTrigger asChild>
          <img
            src={`data:image/svg+xml,${encodeURIComponent(badgeSvg(badge))}`}
            alt={SUPPORTER_BADGES[badge]}
            // Also where the name itself lets the pointer through.
            className="pointer-events-auto absolute left-0 max-w-none"
            style={{ width: size, bottom: -heartHeight / 2 }}
          />
        </TooltipTrigger>
        <TooltipContent className="pointer-events-none">
          <p className="text-sm font-semibold">{SUPPORTER_BADGES[badge]}</p>
          <p className="text-muted-foreground">{MEANINGS[badge]}</p>
        </TooltipContent>
      </Tooltip>
    </span>
  );
}
