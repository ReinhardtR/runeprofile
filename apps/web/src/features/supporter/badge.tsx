import {
  HeartDesign,
  SUPPORTER_BADGES,
  SupporterBadge,
  badgeSvg,
} from "@runeprofile/runescape";

/** The pixel heart next to a supporter's name. */
export function Badge({
  badge,
  design,
  size = 18,
  className,
}: {
  badge: SupporterBadge;
  design?: HeartDesign;
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={`data:image/svg+xml,${encodeURIComponent(badgeSvg(badge, design))}`}
      alt={SUPPORTER_BADGES[badge]}
      title={SUPPORTER_BADGES[badge]}
      style={{ height: badge === "supporter" ? size : size * 1.25 }}
      className={className}
    />
  );
}
